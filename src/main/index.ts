import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, safeStorage, screen, shell } from 'electron'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { extname, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { DisplayInfo } from '@shared/types'
import { openDb, readSqlite } from './db'
import { createRepos } from './db/repos'
import { seed } from './db/seed'
import { createApi } from './ipc'
import { LiveController } from './live'
import { DeepgramStream } from './speech/deepgram'
import { LanServer } from './lan'
import { ObsClient } from './obs'
import { EsvClient } from './esv'
import { ApiBibleClient } from './apibible'
import { apiBibleAppId, apiBibleIdOf, apiBibleInfo, ESV_ID, ESV_INFO, isOnlineBible, type ApiBibleChoice } from '@shared/online-bibles'
import { obsAddress, obsSceneForLive } from '@shared/obs'
import { bibleForLanguagePatch } from '@shared/verse-detect/pair'
import { ImportError, parseBeblia, parseCsvBible, parseOpenLp, parseOpenSong, parseOsis, parseZefania, sniffFormat, type BibleFormat, type OpenLpRows, type ParsedBible } from './import/bibles'
import { UserError, type BibleBundle } from './db/repos'
import { parseSongFile } from './import/songs'
import { AUDIO_EXTS, checkFile, checkSize, extOf, MAX_BYTES, mediaLimit, PICTURE_EXTS, VIDEO_EXTS } from './files'
import type { Service } from '@shared/types'

const isDev = !app.isPackaged
let consoleWin: BrowserWindow | null = null
let displayWin: BrowserWindow | null = null
let stageWin: BrowserWindow | null = null
let deepgram: DeepgramStream | null = null
const obs = new ObsClient()

// local files (theme images, media) are served through cpmedia:// so the renderer never needs file:// access
// The installed app serves its own pages from app://local/ rather than file://. Chromium does not let
// file:// pages start module workers or fetch() files, which the offline speech engine (Whisper + ONNX
// Runtime) needs, so listening did nothing in the installed build while it worked in development.
protocol.registerSchemesAsPrivileged([
  { scheme: 'cpmedia', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true } },
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } }
])
const RENDERER_DIR = join(__dirname, '../renderer')
const APP_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8'
}

// lets the offline speech model use several CPU threads (WebAssembly needs SharedArrayBuffer)
app.commandLine.appendSwitch('enable-features', 'SharedArrayBuffer')

/** True for the app's own pages: app://local/ in the installed app, the Vite dev server in development. */
function isAppUrl(url: string | undefined): boolean {
  if (!url) return false
  try {
    const u = new URL(url)
    if (u.protocol === 'app:' && u.host === 'local') return true
    const dev = isDev ? process.env.ELECTRON_RENDERER_URL : undefined
    return !!dev && u.origin === new URL(dev).origin
  } catch {
    return false
  }
}
/** Web links open in the normal browser; nothing else (files, programs, other schemes) is opened. */
function openOutside(url: string) {
  try {
    if (['https:', 'http:', 'mailto:'].includes(new URL(url).protocol)) void shell.openExternal(url)
  } catch { /* not a URL */ }
}
// Every window (console, output, stage, print) stays on the app's own pages: no navigating to a
// website, no pop-up windows and no <webview>, so outside content never runs next to the app's API.
app.on('web-contents-created', (_e, wc) => {
  wc.on('will-navigate', (e, url) => { if (!isAppUrl(url)) e.preventDefault() })
  wc.on('will-attach-webview', (e) => e.preventDefault())
  wc.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' } })
})

if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => {
  if (consoleWin) { if (consoleWin.isMinimized()) consoleWin.restore(); consoleWin.focus() }
})

function rendererUrl(hash: string): { url?: string; file?: string; hash: string } {
  if (isDev && process.env.ELECTRON_RENDERER_URL) return { url: `${process.env.ELECTRON_RENDERER_URL}#${hash}`, hash }
  return { url: `app://local/index.html#${hash}`, hash }
}
function load(win: BrowserWindow, hash: string) {
  const t = rendererUrl(hash)
  if (t.url) win.loadURL(t.url)
  else win.loadFile(t.file!, { hash: t.hash })
}
const webPrefs = () => ({
  preload: join(__dirname, '../preload/index.js'),
  sandbox: false,
  contextIsolation: true,
  nodeIntegration: false,
  backgroundThrottling: false // the projector and loop timers must not slow down when unfocused
})

let lan: LanServer | null = null
const LAN_EVENTS = new Set(['live:state', 'settings:changed'])
// 'service:add' goes only to the app's own windows (the console adds it to the open service)
function broadcast(channel: string, payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload)
  if (LAN_EVENTS.has(channel)) lan?.broadcast(channel, payload)
}

function listDisplays(): DisplayInfo[] {
  const primary = screen.getPrimaryDisplay().id
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id, label: d.label || `Screen ${i + 1}`, width: d.size.width, height: d.size.height,
    primary: d.id === primary, x: d.bounds.x, y: d.bounds.y
  }))
}

app.whenReady().then(() => {
  const dataDir = app.getPath('userData')
  mkdirSync(dataDir, { recursive: true })
  const db = openDb(join(dataDir, 'churchpresenter.db'))
  const repos = createRepos(db)
  const biblesDir = [join(process.resourcesPath, 'bibles'), join(__dirname, '../../resources/bibles'), join(app.getAppPath(), 'resources/bibles')]
    .find((d) => existsSync(d)) ?? join(process.resourcesPath, 'bibles')
  seed(repos, biblesDir)
  // Window and taskbar icon (the .exe and installer icon comes from build/icon.ico via electron-builder)
  const appIcon = [join(process.resourcesPath, 'icon.png'), join(__dirname, '../../resources/icon.png'), join(app.getAppPath(), 'resources/icon.png')]
    .find((p) => existsSync(p))

  const secretsFile = join(dataDir, 'secrets.bin')
  const readKey = (): string | null => {
    try {
      if (!existsSync(secretsFile)) return null
      const buf = readFileSync(secretsFile)
      return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8')
    } catch { return null }
  }
  if (readKey()) {
    const s = repos.settings.get()
    if (!s.detect.deepgramKeySet) repos.settings.set({ detect: { ...s.detect, deepgramKeySet: true } })
  }

  // ESV: read from Crossway's ESV API with the church's own key, kept encrypted like the others.
  const esvKeyFile = join(dataDir, 'esv-key.bin')
  const readEsvKey = (): string | null => {
    try {
      if (!existsSync(esvKeyFile)) return null
      const buf = readFileSync(esvKeyFile)
      const k = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8')
      return k.trim() || null
    } catch { return null }
  }
  const esv = new EsvClient(readEsvKey)
  if (!!readEsvKey() !== repos.settings.get().esvKeySet) repos.settings.set({ esvKeySet: !!readEsvKey() })

  // API.Bible: the church's own key, kept encrypted on this PC only. The Bibles it can read are listed
  // in Settings, and the ones ticked there show up in the Bible tab next to the installed ones.
  const apiBibleKeyFile = join(dataDir, 'apibible-key.bin')
  const readApiBibleKey = (): string | null => {
    try {
      if (!existsSync(apiBibleKeyFile)) return null
      const buf = readFileSync(apiBibleKeyFile)
      const k = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8')
      return k.trim() || null
    } catch { return null }
  }
  const apiBible = new ApiBibleClient(readApiBibleKey)
  {
    const a = repos.settings.get().apiBible
    if (!!readApiBibleKey() !== a.keySet) repos.settings.set({ apiBible: { ...a, keySet: !!readApiBibleKey() } })
  }
  /** Settings that point at an online Bible that is gone go back to an installed Bible of the same language. */
  const dropOnline = (gone: (id: string) => boolean) => {
    const s = repos.settings.get()
    const installed = repos.bibles.list()
    const fallback = (lang: 'en' | 'fr') => installed.find((b) => b.abbreviation === (lang === 'fr' ? 'LSG' : 'ASV')) ?? installed.find((b) => b.language === lang) ?? null
    const langOf = (id: string) => (s.apiBible.chosen.find((c) => apiBibleAppId(c.bibleId) === id)?.language === 'fr' ? 'fr' : 'en')
    const swap = (id: string | null) => (id && isOnlineBible(id) && gone(id) ? fallback(langOf(id))?.id ?? null : id)
    return { defaultBibleId: swap(s.defaultBibleId), secondBibleId: swap(s.secondBibleId), detect: { ...s.detect, bibleEn: swap(s.detect.bibleEn), bibleFr: swap(s.detect.bibleFr) } }
  }

  const live = new LiveController(repos, (state) => broadcast('live:state', state))

  // OBS: Go Live puts the scripture scene on air (Settings > Stage & OBS). The obs-websocket
  // password is kept encrypted next to the Deepgram key, never in the settings table.
  const obsSecretFile = join(dataDir, 'obs-secret.bin')
  const readObsPassword = (): string | null => {
    try {
      if (!existsSync(obsSecretFile)) return null
      const buf = readFileSync(obsSecretFile)
      const pw = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8')
      return pw || null
    } catch { return null }
  }
  const obsUrl = () => { const o = repos.settings.get().obs; return obsAddress(o.host, o.port) }
  let obsQueue: Promise<unknown> = Promise.resolve()
  live.onGoLive = (item) => {
    const scene = obsSceneForLive(item.kind, repos.settings.get().obs)
    if (!scene) return
    // one switch at a time, so quick Go Lives never fire two transitions over each other
    obsQueue = obsQueue.then(() => obs.switchTo(obsUrl(), readObsPassword(), scene))
      .then((r) => broadcast('obs:status', { ok: true, ...r }))
      .catch((e: Error) => {
        console.warn('[obs]', e.message)
        broadcast('obs:status', { ok: false, scene, error: e.message })
      })
  }

  function openDisplay(id?: number | null) {
    const displays = screen.getAllDisplays()
    const s = repos.settings.get()
    const wanted = id ?? s.displayId
    const target = displays.find((d) => d.id === wanted) ?? displays.find((d) => d.id !== screen.getPrimaryDisplay().id) ?? screen.getPrimaryDisplay()
    if (id != null && id !== s.displayId) repos.settings.set({ displayId: id })
    const single = displays.length === 1
    if (displayWin && !displayWin.isDestroyed()) displayWin.close()
    displayWin = new BrowserWindow({
      x: target.bounds.x, y: target.bounds.y,
      width: single ? 960 : target.bounds.width, height: single ? 540 : target.bounds.height,
      frame: single, fullscreen: !single, backgroundColor: '#000000', show: false,
      title: 'ChurchPresenter output', autoHideMenuBar: true, skipTaskbar: !single, icon: appIcon,
      webPreferences: webPrefs()
    })
    if (!single) displayWin.setAlwaysOnTop(true, 'screen-saver')
    displayWin.once('ready-to-show', () => displayWin?.showInactive())
    displayWin.on('closed', () => { displayWin = null; live.setDisplayOpen(false) })
    load(displayWin, '/display')
    live.setDisplayOpen(true)
    consoleWin?.focus()
  }

  function openStage() {
    if (stageWin && !stageWin.isDestroyed()) { stageWin.focus(); return }
    stageWin = new BrowserWindow({ width: 1024, height: 640, backgroundColor: '#000000', title: 'Stage view', autoHideMenuBar: true, icon: appIcon, webPreferences: webPrefs() })
    stageWin.on('closed', () => { stageWin = null })
    load(stageWin, '/stage')
  }

  const mediaDir = join(dataDir, 'media')
  mkdirSync(mediaDir, { recursive: true })
  const parsed = new Map<string, ParsedBible>()
  const parseBible = (format: BibleFormat, paths: string[]): ParsedBible => {
    const key = `${format}|${paths.join('|')}`
    const hit = parsed.get(key)
    if (hit) return hit
    if (!paths.length) throw new UserError('Pick a file first.')
    for (const p of paths) checkFile(p, { maxBytes: MAX_BYTES.bible })
    let r: ParsedBible
    try {
      const text = (p: string) => readFileSync(p, 'utf8')
      if (format === 'bundle') {
        const bundle = JSON.parse(gunzipSync(readFileSync(paths[0])).toString('utf8')) as BibleBundle
        r = { bundle, verses: bundle.books.reduce((n, b) => n + b.chapters.reduce((m, c) => m + c.filter(Boolean).length, 0), 0), warnings: [] }
      } else if (format === 'openlp') {
        let rows: OpenLpRows
        try {
          rows = readSqlite(paths[0], {
            meta: 'SELECT key, value FROM metadata',
            books: 'SELECT id, book_reference_id, name FROM book',
            verses: 'SELECT book_id, chapter, verse, text FROM verse'
          }) as unknown as OpenLpRows
        } catch (e) {
          throw new UserError(`That doesn't look like an OpenLP Bible file (${(e as Error).message}). Pick a .sqlite file from OpenLP's bibles folder.`)
        }
        r = parseOpenLp(rows)
      } else if (format === 'csv') {
        if (paths.length !== 2) throw new UserError('CSV Bibles come as two files: pick the books file and the verses file together.')
        const [a, b] = paths.map(text)
        // the books file is the shorter one
        r = a.length <= b.length ? parseCsvBible(a, b) : parseCsvBible(b, a)
      } else {
        const xml = text(paths[0]).replace(/^\uFEFF/, '')
        const sniffed = sniffFormat(xml.slice(0, 4000))
        const fmt = sniffed && sniffed !== format ? sniffed : format
        r = fmt === 'osis' ? parseOsis(xml) : fmt === 'zefania' ? parseZefania(xml) : fmt === 'beblia' ? parseBeblia(xml) : parseOpenSong(xml)
      }
    } catch (e) {
      if (e instanceof UserError) throw e
      if (e instanceof ImportError) throw new UserError(e.message)
      throw new UserError(`That file could not be read: ${(e as Error).message}`)
    }
    parsed.set(key, r)
    return r
  }

  const startLan = async () => {
    const s = repos.settings.get().lan
    if (!s.enabled) { await lan?.stop(); return lan?.info }
    lan ??= new LanServer({
      rendererDir: join(__dirname, '../renderer'),
      mediaDir,
      devUrl: isDev ? process.env.ELECTRON_RENDERER_URL : undefined,
      call: (m, a) => call(m, a),
      getPin: () => repos.settings.get().lan.pin
    })
    const info = await lan.start(s.port)
    if (info.error) console.warn('[lan]', info.error)
    return info
  }

  const { call } = createApi(repos, live, {
    onSettings(patch) {
      if ('lan' in patch) void startLan()
      if ('obs' in patch) obs.close() // reconnect with the new address next time
    },
    online: {
      list: () => [
        ...(readEsvKey() ? [ESV_INFO] : []),
        ...(readApiBibleKey() ? repos.settings.get().apiBible.chosen.map(apiBibleInfo) : [])
      ],
      async passage(id, ref) {
        const bibleId = apiBibleIdOf(id)
        if (bibleId) return apiBible.passage(bibleId, ref)
        return { verses: await esv.passage(ref) }
      }
    },
    extra: {
      'esv.setKey'(key: string) {
        const k = String(key ?? '').trim()
        if (k) writeFileSync(esvKeyFile, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(k) : Buffer.from(k))
        else if (existsSync(esvKeyFile)) rmSync(esvKeyFile)
        esv.clear()
        let s = repos.settings.set({ esvKeySet: !!k })
        // the ESV is gone: any setting that pointed at it goes back to an installed English Bible
        if (!k) s = repos.settings.set(dropOnline((id) => id === ESV_ID))
        broadcast('settings:changed', s)
        return s
      },
      'apibible.setKey'(key: string) {
        const k = String(key ?? '').trim()
        if (k) writeFileSync(apiBibleKeyFile, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(k) : Buffer.from(k))
        else if (existsSync(apiBibleKeyFile)) rmSync(apiBibleKeyFile)
        apiBible.clear()
        let s = repos.settings.get()
        if (!k) s = repos.settings.set(dropOnline((id) => apiBibleIdOf(id) !== null))
        s = repos.settings.set({ apiBible: { keySet: !!k, chosen: k ? s.apiBible.chosen : [] } })
        broadcast('settings:changed', s)
        return s
      },
      async 'apibible.list'() {
        if (!readApiBibleKey()) throw new UserError('Paste the API.Bible key and press Save first.')
        try { return await apiBible.bibles() } catch (e) { throw new UserError((e as Error).message) }
      },
      'apibible.setChosen'(chosen: ApiBibleChoice[]) {
        const clean: ApiBibleChoice[] = (Array.isArray(chosen) ? chosen : [])
          .filter((c) => c && typeof c.bibleId === 'string' && c.bibleId.trim())
          .map((c) => ({
            bibleId: c.bibleId.trim(),
            name: String(c.name ?? c.bibleId).slice(0, 120),
            abbreviation: String(c.abbreviation ?? '').slice(0, 12) || 'BIBLE',
            language: c.language === 'fr' ? 'fr' : c.language === 'en' ? 'en' : 'other'
          }))
        const keep = new Set(clean.map((c) => apiBibleAppId(c.bibleId)))
        // swap away from unticked Bibles while the old list still says which language they were
        let s = repos.settings.set(dropOnline((id) => apiBibleIdOf(id) !== null && !keep.has(id)))
        s = repos.settings.set({ apiBible: { ...s.apiBible, chosen: clean } })
        broadcast('settings:changed', s)
        return s
      },
      async 'esv.test'() {
        if (!readEsvKey()) throw new UserError('Paste the ESV key and press Save first.')
        try {
          const v = await esv.passage({ book: 43, chapter: 3, verseFrom: 16 })
          return { ok: v.length > 0 }
        } catch (e) { throw new UserError((e as Error).message) }
      },
      'obs.setPassword'(password: string) {
        const pw = String(password ?? '').trim()
        writeFileSync(obsSecretFile, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(pw) : Buffer.from(pw))
        obs.close()
        const o = repos.settings.get().obs
        const s = repos.settings.set({ obs: { ...o, passwordSet: !!pw } })
        broadcast('settings:changed', s)
        return s
      },
      async 'obs.scenes'() {
        try { return await obs.scenes(obsUrl(), readObsPassword()) } catch (e) { throw new UserError((e as Error).message) }
      },
      async 'obs.test'() {
        const o = repos.settings.get().obs
        if (!o.scene.trim()) throw new UserError('Pick the OBS scene first.')
        try { return await obs.switchTo(obsUrl(), readObsPassword(), o.scene.trim()) } catch (e) { throw new UserError((e as Error).message) }
      },
      'lan.info': () => lan?.info ?? { running: false, port: 0, urls: [], clients: 0 },
      'lan.restart': () => startLan(),
      async 'media.pickBackground'(kind: 'image' | 'video') {
        const r = await dialog.showOpenDialog(consoleWin!, {
          title: kind === 'video' ? 'Choose a background video' : 'Choose a background picture',
          properties: ['openFile'],
          filters: kind === 'video' ? [{ name: 'Video', extensions: ['mp4', 'webm', 'mov', 'm4v'] }] : [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }]
        })
        if (r.canceled || !r.filePaths[0]) return null
        checkFile(r.filePaths[0], kind === 'video' ? { exts: ['mp4', 'webm', 'mov', 'm4v'], maxBytes: MAX_BYTES.video } : { exts: PICTURE_EXTS, maxBytes: MAX_BYTES.picture })
        const dest = join(mediaDir, `${crypto.randomUUID()}${extname(r.filePaths[0]).toLowerCase()}`)
        copyFileSync(r.filePaths[0], dest)
        return dest
      },
      'media.list': (kind: 'image' | 'audio' | 'video') => repos.media.list(kind),
      'media.delete': (ids: string[]) => repos.media.delete(ids),
      'media.setGroup': (ids: string[], group: string) => repos.media.setGroup(ids, group),
      async 'media.import'(kind: 'image' | 'av', group: string) {
        const AUDIO = AUDIO_EXTS
        const VIDEO = VIDEO_EXTS
        const r = await dialog.showOpenDialog(consoleWin!, {
          title: kind === 'image' ? 'Add pictures' : 'Add audio or video', properties: ['openFile', 'multiSelections'],
          filters: kind === 'image'
            ? [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }]
            : [{ name: 'Audio and video', extensions: [...VIDEO, ...AUDIO] }]
        })
        if (r.canceled) return 0
        // every file is checked first, so one wrong file adds nothing rather than half the list
        for (const f of r.filePaths) checkFile(f, { exts: kind === 'image' ? PICTURE_EXTS : [...VIDEO, ...AUDIO], maxBytes: mediaLimit(f) ?? 0 })
        repos.media.add(r.filePaths.map((f) => {
          const ext = extname(f).toLowerCase()
          const dest = join(mediaDir, `${crypto.randomUUID()}${ext}`)
          copyFileSync(f, dest)
          const k = kind === 'image' ? 'image' as const : AUDIO.includes(ext.slice(1)) ? 'audio' as const : 'video' as const
          return { kind: k, name: basename(f).replace(/\.[^.]+$/, ''), path: dest, group }
        }))
        return r.filePaths.length
      },
      async 'songs.importFiles'() {
        const r = await dialog.showOpenDialog(consoleWin!, {
          title: 'Import songs', properties: ['openFile', 'multiSelections'],
          filters: [{ name: 'Songs (OpenLyrics, SongSelect, text)', extensions: ['xml', 'txt', 'usr'] }, { name: 'All files', extensions: ['*'] }]
        })
        if (r.canceled) return null
        const report = { imported: [] as string[], skipped: [] as { file: string; reason: string }[] }
        for (const f of r.filePaths) {
          const name = basename(f)
          try {
            checkFile(f, { maxBytes: MAX_BYTES.song })
            const buf = readFileSync(f)
            // SongSelect sometimes saves UTF-16
            const raw = buf[0] === 0xff && buf[1] === 0xfe ? buf.toString('utf16le') : buf.toString('utf8').replace(/^\uFEFF/, '')
            const song = parseSongFile(raw, name)
            if (repos.songs.exists(song.title)) { report.skipped.push({ file: name, reason: `“${song.title}” is already in the library` }); continue }
            repos.songs.save(song)
            report.imported.push(song.title)
          } catch (e) {
            report.skipped.push({ file: name, reason: (e as Error).message })
          }
        }
        return report
      },
      async 'services.exportFile'(svc: Service) {
        const r = await dialog.showSaveDialog(consoleWin!, {
          title: 'Save the service as a file', defaultPath: `${svc.name.replace(/[^\p{L}\p{N} ._-]+/gu, '').trim() || 'Service'}.cpservice`,
          filters: [{ name: 'ChurchPresenter service', extensions: ['cpservice'] }]
        })
        if (r.canceled || !r.filePath) return null
        // pictures travel inside the file so the service opens on another computer
        const files: Record<string, string> = {}
        for (const it of svc.items) for (const sl of it.payload.slides) {
          if (sl.image && existsSync(sl.image)) files[basename(sl.image)] = readFileSync(sl.image).toString('base64')
        }
        writeFileSync(r.filePath, JSON.stringify({ format: 'churchpresenter-service', version: 1, service: { ...svc, dirty: undefined }, files }))
        return r.filePath
      },
      async 'services.importFile'() {
        const r = await dialog.showOpenDialog(consoleWin!, { title: 'Open a service file', properties: ['openFile'], filters: [{ name: 'ChurchPresenter service', extensions: ['cpservice'] }] })
        if (r.canceled || !r.filePaths[0]) return null
        checkFile(r.filePaths[0], { maxBytes: MAX_BYTES.bundle })
        let data: { format?: string; service?: Service; files?: Record<string, string> }
        try { data = JSON.parse(readFileSync(r.filePaths[0], 'utf8')) } catch { throw new UserError('That file is not a ChurchPresenter service.') }
        if (data.format !== 'churchpresenter-service' || !data.service) throw new UserError('That file is not a ChurchPresenter service.')
        for (const [name, b64] of Object.entries(data.files ?? {})) {
          // only slide pictures travel in a service file; anything else in it is left out
          const file = basename(String(name))
          if (!PICTURE_EXTS.includes(extOf(file)) || typeof b64 !== 'string') continue
          const bytes = Buffer.from(b64, 'base64')
          if (bytes.length > MAX_BYTES.picture) continue
          const dest = join(mediaDir, file)
          if (!existsSync(dest)) writeFileSync(dest, bytes)
        }
        const svc = data.service
        for (const it of svc.items) for (const sl of it.payload.slides) if (sl.image) sl.image = join(mediaDir, basename(sl.image))
        // a new id, so opening a file never overwrites a saved service
        return { ...svc, id: crypto.randomUUID() }
      },
      async 'usage.exportCsv'(from: string, to: string) {
        const rows = repos.usage.report(from, to)
        if (!rows.length) throw new UserError('No songs were shown live in those dates.')
        const r = await dialog.showSaveDialog(consoleWin!, { title: 'Save the song usage report', defaultPath: `Song usage ${from.slice(0, 10)} to ${to.slice(0, 10)}.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }] })
        if (r.canceled || !r.filePath) return null
        const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
        const csv = ['Title,CCLI song number,Copyright,Times shown,Last shown', ...rows.map((x) => [x.title, x.ccli, x.copyright, x.times, new Date(x.last).toLocaleDateString('en-CA')].map(q).join(','))].join('\r\n')
        writeFileSync(r.filePath, '\uFEFF' + csv)
        return r.filePath
      },
      /** print or save as PDF a page the console built (order of service) */
      async 'print.html'(html: string, mode: 'print' | 'pdf', name: string) {
        const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
        try {
          await w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
          if (mode === 'pdf') {
            const r = await dialog.showSaveDialog(consoleWin!, { title: 'Save as PDF', defaultPath: `${name.replace(/[^\p{L}\p{N} ._-]+/gu, '').trim() || 'Order of service'}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] })
            if (r.canceled || !r.filePath) return null
            writeFileSync(r.filePath, await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true }))
            shell.openPath(r.filePath)
            return r.filePath
          }
          await new Promise<void>((resolve, reject) => w.webContents.print({}, (ok, why) => (ok || why === 'cancelled' ? resolve() : reject(new UserError(`Printing failed: ${why}`)))))
          return true
        } finally { w.destroy() }
      },
      async 'themes.exportFile'(id: string) {
        const t = repos.themes.get(id)
        if (!t) throw new UserError('That theme no longer exists.')
        const r = await dialog.showSaveDialog(consoleWin!, { title: 'Export theme', defaultPath: `${t.name.replace(/[^\p{L}\p{N} ._-]+/gu, '')}.cptheme`, filters: [{ name: 'ChurchPresenter theme', extensions: ['cptheme'] }] })
        if (r.canceled || !r.filePath) return null
        const bg = t.data.background
        const file = (bg.type === 'image' || bg.type === 'video') && existsSync(bg.path) ? { name: basename(bg.path), data: readFileSync(bg.path).toString('base64') } : null
        writeFileSync(r.filePath, JSON.stringify({ format: 'churchpresenter-theme', version: 1, name: t.name, data: t.data, file }))
        return r.filePath
      },
      async 'themes.importFile'() {
        const r = await dialog.showOpenDialog(consoleWin!, { title: 'Import a theme', properties: ['openFile'], filters: [{ name: 'ChurchPresenter theme', extensions: ['cptheme'] }] })
        if (r.canceled || !r.filePaths[0]) return null
        checkFile(r.filePaths[0], { maxBytes: MAX_BYTES.bundle })
        let x: { format?: string; name?: string; data?: any; file?: { name: string; data: string } | null }
        try { x = JSON.parse(readFileSync(r.filePaths[0], 'utf8')) } catch { throw new UserError('That file is not a ChurchPresenter theme.') }
        if (x.format !== 'churchpresenter-theme' || !x.data || !x.name) throw new UserError('That file is not a ChurchPresenter theme.')
        if (x.file && (x.data.background?.type === 'image' || x.data.background?.type === 'video')) {
          // the background must be a picture or video of the kind the theme says, within the size limits
          const isVideo = x.data.background.type === 'video'
          const fileName = basename(String(x.file.name ?? ''))
          if (!(isVideo ? VIDEO_EXTS : PICTURE_EXTS).includes(extOf(fileName)) || typeof x.file.data !== 'string') {
            throw new UserError('The background in that theme is not a picture or video ChurchPresenter can use.')
          }
          const bytes = Buffer.from(x.file.data, 'base64')
          checkSize(bytes.length, isVideo ? MAX_BYTES.video : MAX_BYTES.picture, fileName)
          const dest = join(mediaDir, `${crypto.randomUUID()}.${extOf(fileName)}`)
          writeFileSync(dest, bytes)
          x.data.background.path = dest
        }
        let name = x.name
        for (let i = 2; repos.themes.list().some((t) => t.name.toLowerCase() === name.toLowerCase()); i++) name = `${x.name} (${i})`
        return repos.themes.save({ name, data: x.data })
      },
      async 'bibles.pickFiles'(format: BibleFormat) {
        const filters = format === 'csv' ? [{ name: 'CSV', extensions: ['csv', 'txt'] }]
          : format === 'openlp' ? [{ name: 'OpenLP Bible', extensions: ['sqlite', 'sqlite3', 'db'] }, { name: 'All files', extensions: ['*'] }]
          : format === 'bundle' ? [{ name: 'ChurchPresenter Bible', extensions: ['gz'] }]
          : [{ name: 'Bible XML', extensions: ['xml', 'osis', 'zef', 'txt'] }, { name: 'All files', extensions: ['*'] }]
        const openlpDir = join(app.getPath('appData'), 'openlp', 'data', 'bibles')
        const r = await dialog.showOpenDialog(consoleWin!, {
          title: 'Choose the Bible file', properties: format === 'csv' ? ['openFile', 'multiSelections'] : ['openFile'], filters,
          ...(format === 'openlp' && existsSync(openlpDir) ? { defaultPath: openlpDir } : {})
        })
        return r.canceled ? [] : r.filePaths
      },
      'bibles.inspect'(format: BibleFormat, paths: string[]) {
        const r = parseBible(format, paths)
        const { books, ...meta } = r.bundle
        return { ...meta, books: books.length, verses: r.verses, warnings: r.warnings }
      },
      'bibles.import'(format: BibleFormat, paths: string[], meta: Pick<BibleBundle, 'name' | 'abbreviation' | 'language' | 'copyright'> & { useForLanguage?: boolean }) {
        const r = parseBible(format, paths)
        if (!meta.name?.trim()) throw new UserError('Give the Bible a name.')
        if (!meta.abbreviation?.trim()) throw new UserError('Give the Bible a short name, such as LSG.')
        const { useForLanguage, ...m } = meta
        const info = repos.bibles.importBundle({ ...r.bundle, ...m, name: m.name.trim(), abbreviation: m.abbreviation.trim().toUpperCase() })
        parsed.clear()
        const s = repos.settings.get()
        if (useForLanguage) {
          // "use this one for English/French": every place that shows that language switches to it
          repos.settings.set(bibleForLanguagePatch(s, repos.bibles.list(), info))
        } else {
          // first Bible in a language becomes the verse-detection Bible for that language
          if (info.language === 'fr' && !s.detect.bibleFr) repos.settings.set({ detect: { ...s.detect, bibleFr: info.id } })
          if (info.language === 'en' && !s.detect.bibleEn) repos.settings.set({ detect: { ...s.detect, bibleEn: info.id } })
        }
        broadcast('settings:changed', repos.settings.get())
        return info
      }
    },
    listDisplays,
    openDisplay,
    closeDisplay: () => { displayWin?.close() },
    openStage,
    setDeepgramKey(key: string) {
      const k = key.trim()
      writeFileSync(secretsFile, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(k) : Buffer.from(k))
      const s = repos.settings.get()
      broadcast('settings:changed', repos.settings.set({ detect: { ...s.detect, deepgramKeySet: !!k } }))
    },
    cloudStart(language) {
      const key = readKey()
      if (!key) { broadcast('speech:transcript', { text: '', final: false, error: 'Add a Deepgram API key in Listening settings first.' }); return }
      deepgram?.stop()
      deepgram = new DeepgramStream(key, (e) => broadcast('speech:transcript', e))
      deepgram.start(language)
    },
    cloudStop() { deepgram?.stop(); deepgram = null },
    info: () => ({ version: app.getVersion(), dbDriver: db.driver, dataDir, displays: listDisplays().length }),
    broadcast
  })

  // only the app's own pages may use its API (see isAppUrl)
  ipcMain.handle('api', (e, method: string, args: unknown[]) => (isAppUrl(e.senderFrame?.url) ? call(method, args) : { ok: false, error: 'Not allowed.' }))
  void startLan()
  ipcMain.on('speech:audio', (e, chunk: ArrayBuffer) => { if (isAppUrl(e.senderFrame?.url)) deepgram?.send(chunk) })

  // the app's own pages (see RENDERER_DIR above); only files inside the renderer folder
  protocol.handle('app', async (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html'
    const p = resolve(RENDERER_DIR, rel)
    if (!p.startsWith(resolve(RENDERER_DIR) + sep) || !existsSync(p)) return new Response('Not found', { status: 404 })
    const res = await net.fetch(pathToFileURL(p).toString())
    // set the type ourselves: workers and WebAssembly refuse files without the right one
    const type = APP_TYPES[extname(p).toLowerCase()]
    return type ? new Response(res.body, { status: res.status, headers: { 'Content-Type': type } }) : res
  })

  protocol.handle('cpmedia', (req) => {
    // cpmedia://local/<encoded absolute path>; only files the app copied into its media folder
    const p = resolve(decodeURIComponent(new URL(req.url).pathname.replace(/^\//, '')))
    const inside = (process.platform === 'win32' ? p.toLowerCase() : p).startsWith((process.platform === 'win32' ? mediaDir.toLowerCase() : mediaDir) + sep)
    if (!inside || !existsSync(p)) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(p).toString())
  })

  screen.on('display-added', () => broadcast('displays:changed', listDisplays()))
  screen.on('display-removed', () => broadcast('displays:changed', listDisplays()))

  Menu.setApplicationMenu(null)
  consoleWin = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 680, backgroundColor: '#0f1115', show: false,
    title: 'ChurchPresenter', autoHideMenuBar: true, icon: appIcon, webPreferences: webPrefs()
  })
  consoleWin.once('ready-to-show', () => { consoleWin?.maximize(); consoleWin?.show() })
  consoleWin.webContents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' } })
  // the renderer blocks unload while the service has unsaved changes; ask the operator
  consoleWin.webContents.on('will-prevent-unload', (e) => {
    const choice = dialog.showMessageBoxSync(consoleWin!, {
      type: 'question', buttons: ['Close without saving', 'Keep working'], defaultId: 1, cancelId: 1,
      title: 'Unsaved service', message: 'The service has changes that are not saved.', detail: 'Close ChurchPresenter anyway?'
    })
    if (choice === 0) e.preventDefault()
  })
  // closing the console closes every window
  consoleWin.on('closed', () => { consoleWin = null; app.quit() })
  load(consoleWin, '/')
  // warnings and errors from the console window go to <user data>\\logs\\console.log, so a problem
  // seen at church (for example listening not starting) can be looked at afterwards
  const logDir = join(dataDir, 'logs')
  mkdirSync(logDir, { recursive: true })
  consoleWin.webContents.on('console-message', (e) => {
    if (e.level !== 'warning' && e.level !== 'error') return
    try { appendFileSync(join(logDir, 'console.log'), `${new Date().toISOString()} ${e.level} ${e.message}\n`) } catch { /* disk full or locked */ }
  })

  // the mic is only used by the console for verse detection
  consoleWin.webContents.session.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'media' && wc === consoleWin?.webContents))
})

app.on('window-all-closed', () => app.quit())
app.on('before-quit', () => { void lan?.stop(); obs.close() })

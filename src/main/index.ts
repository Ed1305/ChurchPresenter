import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, safeStorage, screen, shell } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { DisplayInfo } from '@shared/types'
import { openDb } from './db'
import { createRepos } from './db/repos'
import { seed } from './db/seed'
import { createApi } from './ipc'
import { LiveController } from './live'
import { DeepgramStream } from './speech/deepgram'

const isDev = !app.isPackaged
let consoleWin: BrowserWindow | null = null
let displayWin: BrowserWindow | null = null
let stageWin: BrowserWindow | null = null
let deepgram: DeepgramStream | null = null

// local files (theme images, media) are served through cpmedia:// so the renderer never needs file:// access
protocol.registerSchemesAsPrivileged([{ scheme: 'cpmedia', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true } }])

// lets the offline speech model use several CPU threads (WebAssembly needs SharedArrayBuffer)
app.commandLine.appendSwitch('enable-features', 'SharedArrayBuffer')

if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => {
  if (consoleWin) { if (consoleWin.isMinimized()) consoleWin.restore(); consoleWin.focus() }
})

function rendererUrl(hash: string): { url?: string; file?: string; hash: string } {
  if (isDev && process.env.ELECTRON_RENDERER_URL) return { url: `${process.env.ELECTRON_RENDERER_URL}#${hash}`, hash }
  return { file: join(__dirname, '../renderer/index.html'), hash }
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

function broadcast(channel: string, payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload)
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

  const live = new LiveController(repos, (state) => broadcast('live:state', state))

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
      title: 'ChurchPresenter output', autoHideMenuBar: true, skipTaskbar: !single,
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
    stageWin = new BrowserWindow({ width: 1024, height: 640, backgroundColor: '#000000', title: 'Stage view', autoHideMenuBar: true, webPreferences: webPrefs() })
    stageWin.on('closed', () => { stageWin = null })
    load(stageWin, '/stage')
  }

  const { call } = createApi(repos, live, {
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

  ipcMain.handle('api', (_e, method: string, args: unknown[]) => call(method, args))
  ipcMain.on('speech:audio', (_e, chunk: ArrayBuffer) => deepgram?.send(chunk))

  protocol.handle('cpmedia', (req) => {
    const p = decodeURIComponent(new URL(req.url).pathname.replace(/^\//, ''))
    return net.fetch(pathToFileURL(p).toString())
  })

  screen.on('display-added', () => broadcast('displays:changed', listDisplays()))
  screen.on('display-removed', () => broadcast('displays:changed', listDisplays()))

  Menu.setApplicationMenu(null)
  consoleWin = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 680, backgroundColor: '#0f1115', show: false,
    title: 'ChurchPresenter', autoHideMenuBar: true, webPreferences: webPrefs()
  })
  consoleWin.once('ready-to-show', () => { consoleWin?.maximize(); consoleWin?.show() })
  consoleWin.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' } })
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

  // the mic is only used by the console for verse detection
  consoleWin.webContents.session.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'media' && wc === consoleWin?.webContents))
})

app.on('window-all-closed', () => app.quit())

// Whitelisted API exposed to the renderer (and later to LAN clients). Every method returns
// { ok: true, data } or { ok: false, error } so friendly messages reach the UI intact.
import { formatRef, parseTypedReference, type ScriptureRef } from '@shared/verse-detect/parse'
import { isOnlineBible } from '@shared/online-bibles'
import { frenchFirst, bibleForLanguagePatch } from '@shared/verse-detect/pair'
import { lanPortClash, obsPortOf, OBS_DEFAULT_PORT, safeLanPort } from '@shared/obs'
import type { BibleInfo, BlankMode, Detection, Service, ServiceItem, Settings, SongSearchField, ThemeData, VerseRange, VerseText } from '@shared/types'
import type { Repos } from './db/repos'
import { UserError } from './db/repos'
import type { LiveController } from './live'

export interface AppHooks {
  listDisplays(): unknown
  openDisplay(id?: number | null): void
  closeDisplay(): void
  openStage(): void
  setDeepgramKey(key: string): void
  cloudStart(language: 'auto' | 'en' | 'fr'): void
  cloudStop(): void
  info(): unknown
  broadcast(channel: string, payload: unknown): void
  onSettings?(patch: Partial<Settings>, s: Settings): void
  /** extra handlers that need Electron (dialogs, files, network) */
  extra: Record<string, (...args: any[]) => unknown>
  /** Bibles read online one passage at a time (ESV with the church's own key) */
  online?: { list(): BibleInfo[]; passage(id: string, ref: ScriptureRef): Promise<{ verses: VerseText[]; copyright?: string }> }
}

const REF_EXAMPLES = ['John 3:16', 'Jn 3:16-18', '1 Cor 13:4-7', 'Ps 23', 'Jean 3.16', 'Romains 8:28']

export function createApi(repos: Repos, live: LiveController, hooks: AppHooks) {
  const toRef = (r: string | ScriptureRef): ScriptureRef => {
    if (typeof r !== 'string') return r
    const ref = parseTypedReference(r)
    if (!ref) throw new UserError(`"${r}" doesn't look like a Bible reference.`, REF_EXAMPLES)
    return ref
  }

  // ---- online Bibles (ESV): listed next to the installed ones, read when a passage is shown ----
  const onlineList = (): BibleInfo[] => hooks.online?.list() ?? []
  const allBibles = (): BibleInfo[] => [...repos.bibles.list(), ...onlineList()]
  /** An installed Bible of the same language that stands in for an online one: for chapter and
   *  verse counts, word search, and the text itself when there is no internet. */
  const standIn = (onlineId?: string | null): BibleInfo => {
    const installed = repos.bibles.list()
    const s = repos.settings.get()
    const lang = onlineList().find((b) => b.id === onlineId)?.language === 'fr' ? 'fr' : 'en'
    const of = (id: string | null | undefined) => installed.find((b) => b.id === id && b.language === lang)
    const b = (lang === 'fr' ? of(s.detect.bibleFr) : of(s.detect.bibleEn)) ?? of(s.defaultBibleId) ?? of(s.secondBibleId)
      ?? installed.find((x) => x.abbreviation === (lang === 'fr' ? 'LSG' : 'ASV')) ?? installed.find((x) => x.language === lang) ?? installed[0]
    if (!b) throw new UserError('Install a Bible as well: an online Bible needs one to fall back on when there is no internet.')
    return b
  }
  const local = (id: string): string => (isOnlineBible(id) ? standIn(id).id : id)
  const lookupWithOnline = async (top: string, ref: ScriptureRef, under: string | null): Promise<VerseRange> => {
    const lTop = local(top)
    const lUnder = under ? local(under) : null
    // the installed text gives the checked verse range, and stays on screen if the service can't be reached
    const range = repos.bibles.lookup(lTop, ref, lUnder && lUnder !== lTop ? lUnder : null)
    const installedTop = { bible: range.bible, verses: range.verses }
    const info = (id: string) => onlineList().find((b) => b.id === id)
    const failed: { id: string; text: string }[] = []
    if (isOnlineBible(top)) {
      try {
        const b = info(top)
        if (!b) throw new Error('That online Bible is not set up any more.')
        const p = await hooks.online!.passage(top, range.ref)
        range.verses = p.verses
        range.bible = p.copyright ? { ...b, copyright: p.copyright } : b
        range.label = formatRef(range.ref, b.language)
        // underneath shows the same installed Bible that stood in for it: put it back as the second line
        if (under && !isOnlineBible(under) && lUnder === lTop) range.second = installedTop
      } catch (e) { failed.push({ id: top, text: (e as Error).message }) }
    }
    if (under && isOnlineBible(under)) {
      try {
        const b = info(under)
        if (!b) throw new Error('That online Bible is not set up any more.')
        const p = await hooks.online!.passage(under, range.ref)
        range.second = { bible: p.copyright ? { ...b, copyright: p.copyright } : b, verses: p.verses }
      } catch (e) { failed.push({ id: under!, text: (e as Error).message }) }
    }
    if (failed.length) range.notice = `${failed[0].text} Showing ${standIn(failed[0].id).abbreviation} instead.`
    return range
  }

  const api = {
    'app.info': () => hooks.info(),

    'settings.get': () => repos.settings.get(),
    'settings.set': (patch: Partial<Settings>) => {
      // the app's own server and the OBS link must not share a port, or the app talks to itself
      if (patch.lan || patch.obs) {
        const cur = repos.settings.get()
        const lan = { ...cur.lan, ...patch.lan }
        const obs = { ...cur.obs, ...patch.obs }
        if (lanPortClash(lan.port, obs)) {
          if (patch.lan && lan.port !== cur.lan.port) {
            throw new UserError(`Port ${lan.port} is the one OBS uses. Pick another port for ChurchPresenter, such as ${safeLanPort(lan.port, obs)}.`)
          }
          if (patch.obs) {
            throw new UserError(`Port ${obsPortOf(obs.host, obs.port)} is ChurchPresenter's own port (phone remote and OBS browser source), so OBS can't use it. OBS normally uses ${OBS_DEFAULT_PORT}.`)
          }
        }
      }
      const s = repos.settings.set(patch)
      if ('themeLevel' in patch || 'globalThemeId' in patch) live.refreshThemes()
      hooks.broadcast('settings:changed', s)
      hooks.onSettings?.(patch, s)
      return s
    },

    'themes.list': () => repos.themes.list(),
    'themes.save': (t: { id?: string; name: string; data: ThemeData }) => { const r = repos.themes.save(t); live.refreshThemes(); return r },
    'themes.delete': (id: string) => repos.themes.delete(id),
    'themes.setGlobal': (id: string) => {
      repos.themes.get(id) ?? (() => { throw new UserError('That theme no longer exists.') })()
      const s = repos.settings.set({ globalThemeId: id })
      live.refreshThemes()
      hooks.broadcast('settings:changed', s)
      return s
    },
    /** from the phone remote: the console owns the service, so it receives the item and adds it */
    'service.add': (item: ServiceItem) => { hooks.broadcast('service:add', item); return true },

    'songs.search': (q: string, field?: SongSearchField) => repos.songs.search(q ?? '', field),
    'songs.names': () => repos.songs.names(),
    'songs.maint': (kind: 'author' | 'topic' | 'songbook') => repos.songs.maint(kind),
    'songs.maintRename': (kind: 'author' | 'topic' | 'songbook', id: string, name: string) => repos.songs.maintRename(kind, id, name),
    'songs.maintDelete': (kind: 'author' | 'topic' | 'songbook', id: string) => repos.songs.maintDelete(kind, id),
    'songs.get': (id: string) => repos.songs.get(id),
    'songs.save': (s: Parameters<Repos['songs']['save']>[0]) => repos.songs.save(s),
    'songs.delete': (ids: string[]) => repos.songs.delete(ids),
    'songs.clone': (id: string) => repos.songs.clone(id),

    'bibles.list': () => allBibles(),
    'bibles.parse': (text: string) => toRef(text),
    'bibles.lookup': (bibleId: string, ref: string | ScriptureRef, secondId?: string | null): VerseRange | Promise<VerseRange> => {
      // with both languages on, French is always on top and English underneath
      const list = allBibles()
      const a = list.find((x) => x.id === bibleId)
      const b = secondId ? list.find((x) => x.id === secondId) ?? null : null
      const [top, under] = a ? frenchFirst(a, b, repos.settings.get().dualLanguage) : [bibleId, secondId ?? null]
      const r = toRef(ref)
      if (isOnlineBible(top) || isOnlineBible(under)) return lookupWithOnline(top, r, under)
      return repos.bibles.lookup(top, r, under)
    },
    // word search and the verse pickers use the installed stand-in: the ESV is only read passage by passage
    'bibles.searchText': (bibleId: string, q: string, mode?: 'all' | 'any') => repos.bibles.searchText(local(bibleId), q, mode),
    'bibles.chapterCount': (bibleId: string, book: number) => repos.bibles.chapterCount(local(bibleId), book),
    'bibles.verseCount': (bibleId: string, book: number, chapter: number) => repos.bibles.verseCount(local(bibleId), book, chapter),
    'bibles.useForLanguage': (id: string) => {
      const list = allBibles()
      const b = list.find((x) => x.id === id)
      if (!b) throw new UserError('That Bible is not installed.')
      const s = repos.settings.set(bibleForLanguagePatch(repos.settings.get(), list, b))
      hooks.broadcast('settings:changed', s)
      return s
    },
    'bibles.delete': (id: string) => {
      if (isOnlineBible(id)) throw new UserError('This Bible is read online. To take it away, remove it (or its key) in Settings ▸ General.')
      return repos.bibles.delete(id)
    },
    'bibles.update': (id: string, meta: Parameters<Repos['bibles']['update']>[1]) => {
      if (isOnlineBible(id)) throw new UserError('This Bible is read online, so its name and notice can’t be changed.')
      return repos.bibles.update(id, meta)
    },
    'usage.report': (from: string, to: string) => repos.usage.report(from, to),
    'usage.clearBefore': (before: string) => repos.usage.clearBefore(before),
    'live.setBackground': (path: string | null) => live.setBackground(path),

    'custom.list': (q?: string) => repos.custom.list(q),
    'custom.get': (id: string) => repos.custom.get(id),
    'custom.save': (c: Parameters<Repos['custom']['save']>[0]) => repos.custom.save(c),
    'custom.delete': (ids: string[]) => repos.custom.delete(ids),

    'services.list': () => repos.services.list(),
    'services.get': (id: string) => repos.services.get(id),
    'services.save': (s: Service) => repos.services.save(s),
    'services.delete': (id: string) => repos.services.delete(id),

    'alerts.list': () => repos.alerts.list(),
    'alerts.save': (text: string) => repos.alerts.save(text),
    'alerts.delete': (id: string) => repos.alerts.delete(id),

    'live.state': () => live.state,
    'live.service': () => live.serviceItems(),
    'live.setService': (svc: Pick<Service, 'items' | 'themeId'>) => live.setService(svc),
    'live.preview': (item: ServiceItem, slide?: number) => live.preview(item, slide),
    'live.goLive': (item: ServiceItem, slide?: number) => live.goLive(item, slide),
    'live.previewToLive': () => live.previewToLive(),
    'live.setSlide': (which: 'preview' | 'live', slide: number) => live.setSlide(which, slide),
    'live.next': (which?: 'preview' | 'live') => live.next(which),
    'live.prev': (which?: 'preview' | 'live') => live.prev(which),
    'live.stepItem': (dir: 1 | -1) => live.stepItem(dir),
    'live.blank': (mode: BlankMode) => live.blank(mode),
    'live.loop': (on: boolean, seconds?: number) => live.loop(on, seconds),
    'live.alert': (text: string) => live.alert(text),
    'live.clear': () => live.clear(),
    'live.mediaPlay': () => live.mediaPlay(),
    'live.mediaPause': () => live.mediaPause(),
    'live.mediaSeek': (s: number) => live.mediaSeek(s),
    'live.mediaReport': (duration: number, ended: boolean) => live.mediaReport(duration, ended),

    'display.list': () => hooks.listDisplays(),
    'display.open': (id?: number | null) => hooks.openDisplay(id),
    'display.close': () => hooks.closeDisplay(),
    'stage.open': () => hooks.openStage(),

    'detect.log': (d: Detection, serviceId: string | null) => repos.detections.log(d, serviceId),
    'detect.action': (id: string, action: 'previewed' | 'live' | 'added' | 'dismissed') => repos.detections.setAction(id, action),
    'detect.history': (limit?: number) => repos.detections.recent(limit),
    'shown.recent': (limit?: number) => repos.shown.recent(limit),
    'shown.remove': (id: string) => repos.shown.remove(id),
    'shown.clear': () => repos.shown.clear(),
    'detect.setKey': (key: string) => hooks.setDeepgramKey(key),
    'detect.cloudStart': (language: 'auto' | 'en' | 'fr') => hooks.cloudStart(language),
    'detect.cloudStop': () => hooks.cloudStop()
  } satisfies Record<string, (...args: any[]) => unknown>
  const all = { ...api, ...hooks.extra } as Record<string, (...a: unknown[]) => unknown>

  async function call(method: string, args: unknown[]): Promise<{ ok: true; data: unknown } | { ok: false; error: string; examples?: string[] }> {
    // own actions only: names such as "constructor" or "toString" are never called
    const fn = typeof method === 'string' && Object.hasOwn(all, method) ? all[method] : undefined
    if (!fn) return { ok: false, error: `Unknown action: ${method}` }
    try {
      return { ok: true, data: await fn(...(Array.isArray(args) ? args : [])) }
    } catch (e) {
      if (e instanceof UserError) return { ok: false, error: e.message, examples: e.examples }
      console.error(`[api] ${method} failed`, e)
      return { ok: false, error: 'Something went wrong. The details are in the log.' }
    }
  }

  return { api, call }
}

export type Api = ReturnType<typeof createApi>['api']

// The one source of truth for what is on screen. Every window (console, projector, stage)
// and every LAN device renders the state this emits; nothing else decides what is live.
import { resolveThemeId, DEFAULT_THEME } from '@shared/theme'
import type { BlankMode, ControllerState, LiveState, Service, ServiceItem, ThemeData } from '@shared/types'
import type { Repos } from './db/repos'

const emptyCtl = (): ControllerState => ({ item: null, slide: 0, theme: null })

export class LiveController {
  state: LiveState = {
    preview: emptyCtl(), live: emptyCtl(), blank: 'none', loop: { on: false, seconds: 5 },
    alert: null, displayOpen: false, serviceItemId: null, rev: 0,
    media: { playing: false, position: 0, at: 0, duration: 0 },
    backgroundOverride: null
  }
  private service: Pick<Service, 'items' | 'themeId'> = { items: [], themeId: null }
  private loopTimer: NodeJS.Timeout | null = null
  private alertTimer: NodeJS.Timeout | null = null

  /** Called after every Go Live (button, Enter, phone remote, next item); used to switch OBS. */
  onGoLive: ((item: ServiceItem) => void) | null = null

  constructor(private repos: Repos, private emit: (s: LiveState) => void) {}

  private push(): LiveState {
    this.state = { ...this.state, rev: this.state.rev + 1 }
    this.emit(this.state)
    return this.state
  }

  setBackground(path: string | null): LiveState {
    this.state = { ...this.state, backgroundOverride: path }
    return this.push()
  }

  themeFor(item: ServiceItem): ThemeData {
    const s = this.repos.settings.get()
    const id = resolveThemeId(s.themeLevel, {
      itemOverride: item.themeId, content: item.payload.contentThemeId ?? null, service: this.service.themeId, global: s.globalThemeId
    })
    return this.repos.themes.get(id)?.data ?? this.repos.themes.get(s.globalThemeId)?.data ?? DEFAULT_THEME
  }

  /** The open service's items (for the phone remote). */
  serviceItems(): ServiceItem[] { return this.service.items }

  /** Called by the console whenever the open service changes (order, items, theme). */
  setService(svc: Pick<Service, 'items' | 'themeId'>): LiveState {
    this.service = svc
    // keep live/preview items fresh if they were edited in the service
    const fresh = (c: ControllerState): ControllerState => {
      if (!c.item) return c
      const it = svc.items.find((i) => i.id === c.item!.id)
      if (!it) return c
      return { item: it, slide: Math.min(c.slide, Math.max(0, it.payload.slides.length - 1)), theme: this.themeFor(it) }
    }
    this.state = { ...this.state, preview: fresh(this.state.preview), live: fresh(this.state.live) }
    return this.push()
  }

  refreshThemes(): LiveState {
    const re = (c: ControllerState): ControllerState => (c.item ? { ...c, theme: this.themeFor(c.item) } : c)
    this.state = { ...this.state, preview: re(this.state.preview), live: re(this.state.live) }
    return this.push()
  }

  preview(item: ServiceItem, slide = 0): LiveState {
    this.state = { ...this.state, preview: { item, slide: clamp(slide, item), theme: this.themeFor(item) } }
    return this.push()
  }

  goLive(item: ServiceItem, slide = 0): LiveState {
    const s = this.repos.settings.get()
    const changedItem = this.state.live.item?.id !== item.id
    this.state = {
      ...this.state,
      live: { item, slide: clamp(slide, item), theme: this.themeFor(item) },
      blank: s.unblankOnGoLive && changedItem ? 'none' : this.state.blank,
      serviceItemId: this.service.items.some((i) => i.id === item.id) ? item.id : null,
      media: changedItem || item.kind === 'media'
        ? { playing: (item.kind === 'media' || !!item.payload.backgroundAudio) && s.mediaAutoplay, position: item.payload.startAt ?? 0, at: Date.now(), duration: 0 }
        : this.state.media
    }
    if (changedItem && item.kind === 'song' && item.refId) {
      try { this.repos.songs.logUsage(item.refId, item.title) } catch { /* usage log is best effort */ }
    }
    if (changedItem && item.kind === 'bible') {
      try { this.repos.shown.log(item) } catch { /* the Read list is best effort */ }
    }
    this.restartLoop()
    const state = this.push()
    try { this.onGoLive?.(item) } catch { /* never let a listener stop Go Live */ }
    return state
  }

  /** Preview -> live, keeping the previewed slide. */
  previewToLive(): LiveState {
    const p = this.state.preview
    if (!p.item) return this.state
    return this.goLive(p.item, p.slide)
  }

  setSlide(which: 'preview' | 'live', slide: number): LiveState {
    const c = this.state[which]
    if (!c.item) return this.state
    this.state = { ...this.state, [which]: { ...c, slide: clamp(slide, c.item) } }
    if (which === 'live') this.restartLoop()
    return this.push()
  }

  next(which: 'preview' | 'live' = 'live'): LiveState {
    const c = this.state[which]
    if (!c.item) return this.state
    const last = c.item.payload.slides.length - 1
    if (c.slide < last) return this.setSlide(which, c.slide + 1)
    const wrap = this.repos.settings.get().wrap
    if (wrap === 'wrap') return this.setSlide(which, 0)
    if (wrap === 'next-item' && which === 'live') return this.stepItem(1)
    return this.state
  }

  prev(which: 'preview' | 'live' = 'live'): LiveState {
    const c = this.state[which]
    if (!c.item) return this.state
    if (c.slide > 0) return this.setSlide(which, c.slide - 1)
    const wrap = this.repos.settings.get().wrap
    if (wrap === 'wrap') return this.setSlide(which, c.item.payload.slides.length - 1)
    if (wrap === 'next-item' && which === 'live') return this.stepItem(-1)
    return this.state
  }

  stepItem(dir: 1 | -1): LiveState {
    const items = this.service.items
    if (!items.length) return this.state
    const idx = items.findIndex((i) => i.id === this.state.serviceItemId)
    const target = idx === -1 ? (dir === 1 ? 0 : items.length - 1) : idx + dir
    if (target < 0 || target >= items.length) return this.state
    return this.goLive(items[target], 0)
  }

  blank(mode: BlankMode): LiveState {
    this.state = { ...this.state, blank: this.state.blank === mode && mode !== 'none' ? 'none' : mode }
    return this.push()
  }

  loop(on: boolean, seconds?: number): LiveState {
    this.state = { ...this.state, loop: { on, seconds: Math.max(1, Math.min(600, seconds ?? this.state.loop.seconds)) } }
    this.restartLoop()
    return this.push()
  }

  private restartLoop(): void {
    if (this.loopTimer) clearInterval(this.loopTimer)
    this.loopTimer = null
    if (!this.state.loop.on || !this.state.live.item) return
    this.loopTimer = setInterval(() => {
      const c = this.state.live
      if (!c.item) return
      const n = c.item.payload.slides.length
      this.state = { ...this.state, live: { ...c, slide: (c.slide + 1) % n } }
      this.push()
    }, this.state.loop.seconds * 1000)
  }

  /** where the live media is now, in seconds */
  mediaPosition(): number {
    const m = this.state.media
    return m.playing ? m.position + (Date.now() - m.at) / 1000 : m.position
  }

  mediaPlay(): LiveState {
    const it = this.state.live.item
    if (it?.kind !== 'media' && !it?.payload.backgroundAudio) return this.state
    this.state = { ...this.state, media: { ...this.state.media, playing: true, position: this.mediaPosition(), at: Date.now() } }
    return this.push()
  }

  mediaPause(): LiveState {
    this.state = { ...this.state, media: { ...this.state.media, playing: false, position: this.mediaPosition(), at: Date.now() } }
    return this.push()
  }

  mediaSeek(seconds: number): LiveState {
    const d = this.state.media.duration
    const pos = Math.max(0, d ? Math.min(seconds, d) : seconds)
    this.state = { ...this.state, media: { ...this.state.media, position: pos, at: Date.now() } }
    return this.push()
  }

  /** the projector reports the real length once the file is loaded, and when playback ends */
  mediaReport(duration: number, ended: boolean): LiveState {
    const m = this.state.media
    if (ended) this.state = { ...this.state, media: { ...m, playing: false, position: duration, at: Date.now(), duration } }
    else if (Math.abs(m.duration - duration) > 0.01) this.state = { ...this.state, media: { ...m, duration } }
    else return this.state
    return this.push()
  }

  alert(text: string): LiveState {
    const s = this.repos.settings.get()
    if (this.alertTimer) clearTimeout(this.alertTimer)
    if (!text.trim()) { this.state = { ...this.state, alert: null }; return this.push() }
    const until = Date.now() + s.alert.seconds * 1000
    this.state = { ...this.state, alert: { text: text.trim(), until } }
    this.alertTimer = setTimeout(() => { this.state = { ...this.state, alert: null }; this.push() }, s.alert.seconds * 1000)
    return this.push()
  }

  setDisplayOpen(open: boolean): LiveState {
    this.state = { ...this.state, displayOpen: open }
    return this.push()
  }

  clear(): LiveState {
    if (this.loopTimer) clearInterval(this.loopTimer)
    this.state = { ...this.state, live: emptyCtl(), serviceItemId: null, loop: { ...this.state.loop, on: false } }
    return this.push()
  }
}

const clamp = (slide: number, item: ServiceItem) => Math.max(0, Math.min(slide, item.payload.slides.length - 1))

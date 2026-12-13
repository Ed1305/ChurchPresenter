// Live verse detection: microphone -> speech engine (offline Whisper or cloud Deepgram)
// -> shared VerseDetector -> detection cards, optionally loaded into Preview. A detected verse
// only reaches the projector when the operator approves it (a click, or the L key).
import { useSyncExternalStore } from 'react'
import { VerseDetector, type SpeechLang } from '@shared/verse-detect/detector'
import { formatRef, type ScriptureRef } from '@shared/verse-detect/parse'
import { pairFor } from '@shared/verse-detect/pair'
import { awaitingApproval, normalizeDetectMode, type DetectionHistoryRow } from '@shared/verse-detect/approval'
import type { Settings, VerseRange } from '@shared/types'
import { call, on } from '../api'
import { bibleItem } from '../items'
import { useStore, type DetectionCard } from '../store'

export interface EngineStatus {
  state: 'off' | 'starting' | 'loading-model' | 'listening' | 'error'
  message?: string
  progress?: number
  level: number // 0..1 mic level
  transcript: string // most recent recognised words
  device?: string
  unseen: number
  /** listening, but no sound has reached the app from the microphone for a while */
  quiet?: boolean
}

const SAMPLE_RATE = 16000
const WINDOW_S = 10 // seconds of audio given to Whisper each time (Whisper pads to 30 s, so longer costs little)
const STEP_S = 2 // how often a new window is transcribed
const GATE = 0.006 // RMS below this (after the boost) is treated as silence; low so a distant speaker still counts
const QUIET_MS = 8000 // this long with no sound at all from the mic: tell the operator

const WORKLET = `
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = []; this.n = 0 }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0]
    if (ch) { this.buf.push(new Float32Array(ch)); this.n += ch.length }
    if (this.n >= 1600) { // ~100 ms at 16 kHz
      const out = new Float32Array(this.n); let o = 0
      for (const b of this.buf) { out.set(b, o); o += b.length }
      this.port.postMessage(out, [out.buffer]); this.buf = []; this.n = 0
    }
    return true
  }
}
registerProcessor('cp-tap', Tap)`

class Engine {
  private status: EngineStatus = { state: 'off', level: 0, transcript: '', unseen: 0 }
  private listeners = new Set<() => void>()
  private detector = new VerseDetector()
  private stream: MediaStream | null = null
  private ctx: AudioContext | null = null
  private worker: Worker | null = null
  private ring = new Float32Array(SAMPLE_RATE * 30)
  private ringPos = 0
  private ringFilled = 0
  private sinceStep = 0
  private busy = false
  private seq = 0
  private offTranscript: (() => void) | null = null
  private settings: Settings['detect'] | null = null
  private lastSound = 0
  private boost: GainNode | null = null

  // ---------- subscription (React) ----------
  private emit(patch: Partial<EngineStatus>) {
    this.status = { ...this.status, ...patch }
    this.listeners.forEach((l) => l())
  }
  subscribe = (l: () => void) => { this.listeners.add(l); return () => this.listeners.delete(l) }
  getStatus = () => this.status
  useStatus = () => useSyncExternalStore(this.subscribe, this.getStatus)
  useUnseen = () => useSyncExternalStore(this.subscribe, () => this.status.unseen)
  markSeen() { if (this.status.unseen) this.emit({ unseen: 0 }) }

  // ---------- lifecycle ----------
  async start(): Promise<void> {
    if (this.status.state !== 'off' && this.status.state !== 'error') return
    const settings = useStore.getState().settings
    if (!settings) return
    this.settings = settings.detect
    this.detector = new VerseDetector({ threshold: settings.detect.threshold })
    this.emit({ state: 'starting', message: undefined, transcript: '', progress: undefined })
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: settings.detect.micDeviceId ? { exact: settings.detect.micDeviceId } : undefined,
          // echo cancellation and noise suppression treat a distant voice in a hall as noise, so they
          // stay off unless asked; automatic gain lifts a quiet speaker
          channelCount: 1, echoCancellation: false, noiseSuppression: !!settings.detect.cleanNoise, autoGainControl: true
        }
      })
    } catch (e) {
      const name = (e as DOMException).name
      console.error('[listening] microphone', name, (e as Error).message)
      this.emit({ state: 'error', message: name === 'NotFoundError' || name === 'OverconstrainedError' ? 'That microphone is not connected. Pick another one in Listening settings.' : 'The microphone could not be opened. In Windows Settings > Privacy & security > Microphone, turn on "Let desktop apps access your microphone".' })
      return
    }
    try {
      this.ctx = new AudioContext({ sampleRate: SAMPLE_RATE })
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }))
      await this.ctx.audioWorklet.addModule(url)
      URL.revokeObjectURL(url)
      const src = this.ctx.createMediaStreamSource(this.stream)
      // cut hall rumble and handling noise below the voice, then apply the operator's boost
      const highpass = this.ctx.createBiquadFilter()
      highpass.type = 'highpass'
      highpass.frequency.value = 90
      this.boost = this.ctx.createGain()
      this.boost.gain.value = clampBoost(settings.detect.micBoost)
      const tap = new AudioWorkletNode(this.ctx, 'cp-tap')
      tap.port.onmessage = (ev) => this.onAudio(ev.data as Float32Array)
      src.connect(highpass).connect(this.boost).connect(tap)
      // keep the graph pulling without making a sound
      const mute = this.ctx.createGain()
      mute.gain.value = 0
      tap.connect(mute).connect(this.ctx.destination)
    } catch (e) {
      this.stop()
      this.emit({ state: 'error', message: `Audio could not start: ${(e as Error).message}` })
      return
    }

    if (settings.detect.engine === 'cloud') {
      this.offTranscript = on('speech:transcript', (t: { text: string; final: boolean; language?: SpeechLang; error?: string; status?: string }) => {
        if (t.error) { this.emit({ state: 'error', message: t.error }); this.stop(true); return }
        if (t.status === 'open') this.emit({ state: 'listening', device: 'cloud' })
        if (!t.text) return
        this.emit({ transcript: t.text })
        if (t.final) this.handleText(t.text, t.language)
      })
      await call('detect.cloudStart', settings.detect.language)
    } else {
      this.emit({ state: 'loading-model', progress: 0 })
      try {
        this.worker = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' })
      } catch (e) {
        console.error('[listening] speech engine could not start', e)
        this.stop()
        this.emit({ state: 'error', message: `The speech engine could not start (${(e as Error).message}).` })
        return
      }
      // a worker that fails to load reports here, not through onmessage; without this the panel
      // would sit on "Loading the speech model" for ever
      this.worker.onerror = (ev) => {
        ev.preventDefault?.()
        const why = ev.message || 'the engine files could not be loaded'
        console.error('[listening] speech engine failed', why)
        this.stop()
        this.emit({ state: 'error', message: `The speech engine stopped (${why}). Try Start listening again; if it keeps failing, switch to Cloud in Listening settings.` })
      }
      this.worker.onmessage = (ev) => {
        const m = ev.data
        if (m.type === 'progress') this.emit({ progress: m.progress })
        else if (m.type === 'ready') this.emit({ state: 'listening', device: m.device, progress: undefined })
        else if (m.type === 'result') {
          this.busy = false
          const texts = (m.texts ?? []) as { text: string; language: SpeechLang }[]
          if (texts.length) {
            this.emit({ transcript: texts.length > 1 ? texts.map((t) => `${t.language.toUpperCase()}: ${t.text}`).join('\n') : texts[0].text })
            void (async () => { for (const t of texts) await this.handleText(t.text, t.language) })()
          }
        } else if (m.type === 'error') {
          this.busy = false
          console.error('[listening]', m.message)
          if (this.status.state === 'loading-model') {
            this.emit({ state: 'error', message: `The speech model could not be loaded (${m.message}). The first start needs internet to download it.` })
            this.stop(true)
          }
        }
      }
      this.worker.postMessage({ type: 'load', model: settings.detect.model, ortBase: new URL('ort/', document.baseURI).href })
    }
  }

  stop(keepError = false): void {
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    this.ctx?.close().catch(() => {})
    this.ctx = null
    this.boost = null
    this.worker?.terminate()
    this.worker = null
    this.offTranscript?.()
    this.offTranscript = null
    if (this.settings?.engine === 'cloud') call('detect.cloudStop').catch(() => {})
    this.busy = false
    this.ringFilled = 0
    this.lastSound = 0
    if (!keepError || this.status.state !== 'error') this.emit({ state: 'off', level: 0, progress: undefined, quiet: false })
  }

  /** Change the microphone boost while listening (the settings slider). */
  setBoost(n: number) {
    if (this.boost && this.ctx) this.boost.gain.setTargetAtTime(clampBoost(n), this.ctx.currentTime, 0.05)
  }

  // ---------- audio ----------
  private onAudio(chunk: Float32Array) {
    let sum = 0
    for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i]
    const rms = Math.sqrt(sum / chunk.length)
    const t = performance.now()
    if (!this.lastSound || rms > 0.002) this.lastSound = t
    const quiet = t - this.lastSound > QUIET_MS
    this.emit(quiet === !!this.status.quiet ? { level: Math.min(1, rms * 8) } : { level: Math.min(1, rms * 8), quiet })

    if (this.settings?.engine === 'cloud') {
      const pcm = new Int16Array(chunk.length)
      for (let i = 0; i < chunk.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, chunk[i] * 32767))
      window.cp.sendAudio(pcm.buffer)
      return
    }
    // ring buffer for the rolling Whisper window
    for (let i = 0; i < chunk.length; i++) {
      this.ring[this.ringPos] = chunk[i]
      this.ringPos = (this.ringPos + 1) % this.ring.length
    }
    this.ringFilled = Math.min(this.ring.length, this.ringFilled + chunk.length)
    this.sinceStep += chunk.length
    if (this.sinceStep >= STEP_S * SAMPLE_RATE && this.status.state === 'listening' && !this.busy) {
      this.sinceStep = 0
      const n = Math.min(this.ringFilled, WINDOW_S * SAMPLE_RATE)
      const win = new Float32Array(n)
      const start = (this.ringPos - n + this.ring.length) % this.ring.length
      for (let i = 0; i < n; i++) win[i] = this.ring[(start + i) % this.ring.length]
      let peak = 0
      for (let i = 0; i < n; i += 160) { let s = 0; for (let j = i; j < Math.min(n, i + 160); j++) s += win[j] * win[j]; peak = Math.max(peak, Math.sqrt(s / 160)) }
      if (peak < GATE) return
      this.busy = true
      const lang = this.settings?.language === 'auto' ? null : this.settings?.language ?? null
      this.worker?.postMessage({ type: 'transcribe', id: ++this.seq, audio: win, language: lang }, [win.buffer])
    }
  }

  // ---------- detection ----------
  private async handleText(text: string, engineLang?: SpeechLang) {
    const forced = this.settings?.language
    const lang = forced && forced !== 'auto' ? forced : engineLang
    const found = this.detector.feed(text, lang)
    for (const d of found) {
      const s = useStore.getState().settings!
      const { bibleId, secondId } = pairFor(d.language, s)
      if (!bibleId) continue
      let range: VerseRange
      try {
        range = await call<VerseRange>('bibles.lookup', bibleId, { book: d.book, chapter: d.chapter, verseFrom: d.verseFrom, verseTo: d.verseTo }, secondId)
      } catch { continue } // e.g. "John 3:99" mis-heard: no such verse, drop it
      const card: DetectionCard = {
        ...d, bibleId, secondId, label: `${range.label} (${range.bible.abbreviation}${range.second ? ` + ${range.second.bible.abbreviation}` : ''})`,
        text: range.verses.map((v) => v.text).join(' '), status: 'new'
      }
      useStore.getState().pushDetection(card)
      this.emit({ unseen: this.status.unseen + 1 })
      call('detect.log', d, useStore.getState().service.id).catch(() => {})
      // never straight to the projector: at most into Preview, then it waits for the operator
      if (normalizeDetectMode(s.detect.mode) === 'auto-preview') await this.act(card, 'preview', range)
    }
  }

  /** The verse waiting for the operator's approval, if any (the newest detection). */
  awaiting(): DetectionCard | null { return awaitingApproval(useStore.getState().detections) }

  /** The operator approved the waiting verse (button or L key): put it on the projector. */
  async approve(): Promise<DetectionCard | null> {
    const card = this.awaiting()
    if (!card) return null
    await this.act(card, 'live')
    return card
  }

  /** Preview / live / add a detected verse (also used by the card buttons). */
  async act(card: DetectionCard, action: 'preview' | 'live' | 'add', range?: VerseRange) {
    const s = useStore.getState().settings!
    const r = range ?? await call<VerseRange>('bibles.lookup', card.bibleId, { book: card.book, chapter: card.chapter, verseFrom: card.verseFrom, verseTo: card.verseTo }, card.secondId ?? null)
    const item = bibleItem(r, s)
    if (action === 'add') useStore.getState().addItem(item, true)
    else await call(action === 'live' ? 'live.goLive' : 'live.preview', item, 0)
    const status = action === 'add' ? 'added' : action === 'live' ? 'live' : 'previewed'
    useStore.getState().setDetectionStatus(card.id, status)
    call('detect.action', card.id, status).catch(() => {})
  }

  /** Preview or go live with an earlier detection from the history panel. */
  async showFromHistory(row: DetectionHistoryRow, action: 'preview' | 'live') {
    const s = useStore.getState().settings!
    const { bibleId, secondId } = pairFor(row.language, s)
    if (!bibleId) throw new Error('No Bible is installed for this language. Add one in Settings.')
    const ref: ScriptureRef = { book: row.book, chapter: row.chapter, verseFrom: row.verseFrom, verseTo: row.verseTo }
    const r = await call<VerseRange>('bibles.lookup', bibleId, ref, secondId)
    await call(action === 'live' ? 'live.goLive' : 'live.preview', bibleItem(r, s), 0)
    call('detect.action', row.id, action === 'live' ? 'live' : 'previewed').catch(() => {})
    return r
  }

  dismiss(card: DetectionCard) {
    useStore.getState().setDetectionStatus(card.id, 'dismissed')
    call('detect.action', card.id, 'dismissed').catch(() => {})
  }

  /** For testing without a microphone: run typed text through the same pipeline. */
  simulate(text: string) {
    if (!this.settings) this.settings = useStore.getState().settings?.detect ?? null
    this.emit({ transcript: text })
    return this.handleText(text)
  }

  describe(card: DetectionCard) { return formatRef(card, card.language) }
}

const clampBoost = (n: unknown) => Math.max(1, Math.min(8, Number(n) || 1))

export const detectEngine = new Engine()

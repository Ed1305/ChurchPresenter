// Streaming verse detector: feed it transcript segments as they arrive; it returns new
// detections, carrying book/chapter context forward ("John 3 ... verse 16") and
// suppressing repeats from overlapping recognition windows.
import { BOOKS } from '../books'
import { RefMatch, ScriptureRef, parseReferences, refKey } from './parse'

export type SpeechLang = 'en' | 'fr'

export interface Detection extends ScriptureRef {
  id: string
  confidence: number
  language: SpeechLang
  phrase: string
  spokenText: string
  at: number
  /** id of an earlier detection this one refines (e.g. "John 3:16" -> "John 3:16-18") */
  supersedes?: string
}

export interface DetectorOptions {
  threshold?: number // minimum confidence to report (default 0.7)
  dedupeMs?: number // same reference within this window is ignored (default 60 s)
  contextMs?: number // how long a book/chapter stays "current" (default 25 s)
  now?: () => number
  idFactory?: () => string
}

const FR_MARKERS = new Set(['chapitre', 'verset', 'versets', 'et', 'le', 'la', 'les', 'des', 'du', 'est', 'que', 'dans', 'nous', 'vous', 'il', 'dit', 'qui', 'pas', 'une', 'avec', 'pour', 'sur', 'au', 'mes', 'freres', 'seigneur', 'dieu', 'jesus', 'parole', 'lisons', 'ouvrez', 'ouvrons'])
const EN_MARKERS = new Set(['chapter', 'verse', 'verses', 'and', 'the', 'of', 'is', 'that', 'in', 'we', 'you', 'he', 'says', 'who', 'not', 'with', 'for', 'on', 'my', 'brothers', 'lord', 'god', 'word', 'read', 'turn', 'open', 'let', 'us'])

/** Rough language guess from function words (used when the speech engine does not say). */
export function guessLanguage(text: string): SpeechLang {
  const words = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z]+/)
  let fr = 0
  let en = 0
  for (const w of words) {
    if (FR_MARKERS.has(w)) fr++
    if (EN_MARKERS.has(w)) en++
  }
  return fr > en ? 'fr' : 'en'
}

let counter = 0
const defaultId = () => `d${Date.now().toString(36)}${(counter++).toString(36)}`

export class VerseDetector {
  private threshold: number
  private dedupeMs: number
  private contextMs: number
  private now: () => number
  private id: () => string
  private recent = new Map<string, number>()
  private last: { book: number; chapter: number; at: number; detectionId?: string; ref?: ScriptureRef } | null = null

  constructor(opts: DetectorOptions = {}) {
    this.threshold = opts.threshold ?? 0.7
    this.dedupeMs = opts.dedupeMs ?? 60_000
    this.contextMs = opts.contextMs ?? 25_000
    this.now = opts.now ?? (() => Date.now())
    this.id = opts.idFactory ?? defaultId
  }

  setThreshold(t: number): void { this.threshold = t }

  reset(): void {
    this.recent.clear()
    this.last = null
  }

  feed(text: string, language?: SpeechLang): Detection[] {
    const at = this.now()
    const lang = language ?? guessLanguage(text)
    const out: Detection[] = []
    for (const m of parseReferences(text, 'spoken')) {
      const ref = this.resolve(m, at)
      if (!ref) continue
      // remember context even for low-confidence chapter-only mentions
      this.last = { book: ref.book, chapter: ref.chapter, at, detectionId: this.last?.detectionId, ref: this.last?.ref }
      if (m.confidence < this.threshold) continue
      if (ref.verseFrom === undefined && m.confidence < 0.9) continue // chapter-only needs to be explicit typed-level
      const key = refKey(ref)
      const seen = this.recent.get(key)
      if (seen !== undefined && at - seen < this.dedupeMs) continue
      // a broader reference covered by a recent detection is a repeat, not new
      if (this.coveredByRecent(ref, at)) continue
      this.recent.set(key, at)
      const det: Detection = {
        id: this.id(), ...ref, confidence: round2(m.confidence), language: lang,
        phrase: m.phrase, spokenText: text.trim(), at
      }
      const prev = this.last?.ref
      if (prev && this.last?.detectionId && prev.book === ref.book && prev.chapter === ref.chapter &&
          prev.verseFrom === ref.verseFrom && (ref.verseTo ?? 0) > (prev.verseTo ?? prev.verseFrom ?? 0)) {
        det.supersedes = this.last.detectionId
      }
      this.last = { book: ref.book, chapter: ref.chapter, at, detectionId: det.id, ref }
      out.push(det)
    }
    this.prune(at)
    return out
  }

  private resolve(m: RefMatch, at: number): ScriptureRef | null {
    let { book, chapter } = m
    if (m.needs) {
      if (!this.last || at - this.last.at > this.contextMs) return null
      if (m.needs === 'book') book = this.last.book
      if (m.needs === 'chapter') { book = this.last.book; chapter = this.last.chapter }
    }
    const def = BOOKS[book - 1]
    if (!def || chapter < 1 || chapter > def.chapters) return null
    return { book, chapter, verseFrom: m.verseFrom, verseTo: m.verseTo }
  }

  private coveredByRecent(ref: ScriptureRef, at: number): boolean {
    if (ref.verseFrom === undefined) return false
    for (const [key, t] of this.recent) {
      if (at - t >= this.dedupeMs) continue
      const [b, c, range] = key.split(':')
      if (Number(b) !== ref.book || Number(c) !== ref.chapter) continue
      const [f, to] = range.split('-')
      if (f === '') continue
      const from = Number(f)
      const end = to ? Number(to) : from
      const rEnd = ref.verseTo ?? ref.verseFrom
      if (ref.verseFrom >= from && rEnd <= end) return true
    }
    return false
  }

  private prune(at: number): void {
    for (const [k, t] of this.recent) if (at - t > this.dedupeMs * 2) this.recent.delete(k)
  }
}

const round2 = (n: number) => Math.round(n * 100) / 100

// ESV text from Crossway's ESV API (api.esv.org), fetched when a passage is shown.
// Crossway's terms for the free, non-commercial key: at most 500 verses (or half a book) per
// request and in any local cache, the "ESV" mark on every quotation and the copyright notice.
// So nothing is stored on disk here: a small in-memory cache of at most 500 verses, emptied
// when the key changes or the app closes.
import { bookName } from '@shared/books'
import type { ScriptureRef } from '@shared/verse-detect/parse'
import type { VerseText } from '@shared/types'

export const ESV_ENDPOINT = 'https://api.esv.org/v3/passage/text/'
export const ESV_CACHE_MAX_VERSES = 500
const TIMEOUT_MS = 6000

type FetchFn = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>

/** "John 3:16-18", "Psalms 23" (whole chapter) */
export function esvQuery(ref: ScriptureRef): string {
  const base = `${bookName(ref.book, 'en')} ${ref.chapter}`
  if (ref.verseFrom == null) return base
  return ref.verseTo != null && ref.verseTo !== ref.verseFrom ? `${base}:${ref.verseFrom}-${ref.verseTo}` : `${base}:${ref.verseFrom}`
}

export function esvUrl(ref: ScriptureRef): string {
  const p = new URLSearchParams({
    q: esvQuery(ref),
    'include-passage-references': 'false',
    'include-verse-numbers': 'true',
    'include-first-verse-numbers': 'true',
    'include-footnotes': 'false',
    'include-headings': 'false',
    'include-short-copyright': 'false',
    'include-copyright': 'false',
    'include-selahs': 'true',
    'indent-poetry': 'false',
    'indent-paragraphs': '0',
    'indent-declares': '0',
    'indent-psalm-doxology': '0'
  })
  return `${ESV_ENDPOINT}?${p.toString()}`
}

/** Splits the API's "[16] For God so loved… [17] For God did not…" into verses. */
export function parseEsvPassage(json: any, ref: ScriptureRef): VerseText[] {
  const parsed: number[][] = Array.isArray(json?.parsed) ? json.parsed : []
  const first = parsed[0]?.[0]
  if (!first) return []
  const book = Math.floor(first / 1_000_000)
  const chapter = Math.floor(first / 1000) % 1000
  // the service understood a different passage (e.g. a book it names differently): don't show it
  if (book !== ref.book || chapter !== ref.chapter) return []
  const text = (Array.isArray(json?.passages) ? json.passages : []).join(' ')
  const out: VerseText[] = []
  const re = /\[(?:(\d+):)?(\d+)\]/g
  const marks: { verse: number; start: number; end: number }[] = []
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m[1] && Number(m[1]) !== ref.chapter) continue
    marks.push({ verse: Number(m[2]), start: m.index, end: m.index + m[0].length })
  }
  marks.forEach((mk, i) => {
    const body = text.slice(mk.end, i + 1 < marks.length ? marks[i + 1].start : undefined).replace(/\s+/g, ' ').trim()
    if (body) out.push({ book: ref.book, chapter: ref.chapter, verse: mk.verse, text: body })
  })
  return out
}

export class EsvClient {
  private cache = new Map<string, VerseText[]>()
  private cachedVerses = 0
  private lastKey: string | null = null

  constructor(private getKey: () => string | null, private fetchFn: FetchFn = fetch as unknown as FetchFn) {}

  /** forget every cached verse (key changed, or asked to) */
  clear(): void { this.cache.clear(); this.cachedVerses = 0 }

  get cacheSize(): number { return this.cachedVerses }

  async passage(ref: ScriptureRef): Promise<VerseText[]> {
    const key = this.getKey()
    if (!key) throw new Error('No ESV key is saved. Add it in Settings ▸ General.')
    if (key !== this.lastKey) { this.clear(); this.lastKey = key }
    const q = esvQuery(ref)
    const hit = this.cache.get(q)
    if (hit) { this.cache.delete(q); this.cache.set(q, hit); return hit } // most recently used last

    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
    let res: Awaited<ReturnType<FetchFn>>
    try {
      res = await this.fetchFn(esvUrl(ref), { headers: { Authorization: `Token ${key}` }, signal: ctl.signal })
    } catch {
      throw new Error('The ESV service could not be reached (no internet?).')
    } finally { clearTimeout(timer) }
    if (res.status === 401 || res.status === 403) throw new Error('The ESV service refused the key. Check it in Settings ▸ General.')
    if (res.status === 429) throw new Error('The ESV service is busy (too many requests). Try again in a minute.')
    if (!res.ok) throw new Error(`The ESV service answered with an error (${res.status}).`)
    const verses = parseEsvPassage(await res.json(), ref)
    if (!verses.length) throw new Error(`${q} was not found in the ESV.`)
    this.remember(q, verses)
    return verses
  }

  private remember(q: string, verses: VerseText[]): void {
    if (verses.length > ESV_CACHE_MAX_VERSES) return
    this.cache.set(q, verses)
    this.cachedVerses += verses.length
    // drop the oldest passages until the cache is back within Crossway's 500-verse limit
    for (const [k, v] of this.cache) {
      if (this.cachedVerses <= ESV_CACHE_MAX_VERSES) break
      this.cache.delete(k)
      this.cachedVerses -= v.length
    }
  }
}

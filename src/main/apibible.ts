// Bibles from API.Bible (rest.api.bible), read with the church's own key when a passage is shown.
// Which Bibles a key can read depends on the account: licensed ones such as the NIV appear only
// once the publisher has approved that account. Nothing is stored on disk; a small in-memory
// cache keeps at most 500 verses.
import type { ScriptureRef } from '@shared/verse-detect/parse'
import type { VerseText } from '@shared/types'
import type { ApiBibleChoice } from '@shared/online-bibles'
import { splitNumberedVerses, type FetchFn } from './esv'
import { PassageCache } from './passage-cache'

export const API_BIBLE_BASE = 'https://rest.api.bible/v1'
const TIMEOUT_MS = 8000

/** USFM book codes used by API.Bible, in canonical order (1 = Genesis … 66 = Revelation). */
const BOOK_CODES = [
  'GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA', '1KI', '2KI', '1CH', '2CH', 'EZR', 'NEH', 'EST', 'JOB',
  'PSA', 'PRO', 'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK', 'DAN', 'HOS', 'JOL', 'AMO', 'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP',
  'HAG', 'ZEC', 'MAL', 'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH', '2TH', '1TI',
  '2TI', 'TIT', 'PHM', 'HEB', 'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV'
]

export const bookCode = (book: number): string => {
  const c = BOOK_CODES[book - 1]
  if (!c) throw new Error(`Book ${book} is not in the Bible.`)
  return c
}

/** "JHN.3" for a whole chapter, "JHN.3.16" or "JHN.3.16-JHN.3.18" for verses */
export function apiBiblePassageId(ref: ScriptureRef): string {
  const ch = `${bookCode(ref.book)}.${ref.chapter}`
  if (ref.verseFrom == null) return ch
  return ref.verseTo != null && ref.verseTo !== ref.verseFrom ? `${ch}.${ref.verseFrom}-${ch}.${ref.verseTo}` : `${ch}.${ref.verseFrom}`
}

export function apiBiblePassageUrl(bibleId: string, ref: ScriptureRef): string {
  const p = new URLSearchParams({
    'content-type': 'text',
    'include-notes': 'false',
    'include-titles': 'false',
    'include-chapter-numbers': 'false',
    'include-verse-numbers': 'true',
    'include-verse-spans': 'false'
  })
  const id = apiBiblePassageId(ref)
  // a whole chapter is a chapter; a verse or range is a passage
  const kind = ref.verseFrom == null ? 'chapters' : 'passages'
  return `${API_BIBLE_BASE}/bibles/${encodeURIComponent(bibleId)}/${kind}/${encodeURIComponent(id)}?${p.toString()}`
}

const toLang = (iso?: string): 'en' | 'fr' | 'other' => (iso === 'eng' ? 'en' : iso === 'fra' ? 'fr' : 'other')

/** The Bibles a key can read, English and French first. */
export function parseBibleList(json: any): ApiBibleChoice[] {
  const rows: any[] = Array.isArray(json?.data) ? json.data : []
  const order = { en: 0, fr: 1, other: 2 }
  return rows
    .filter((b) => typeof b?.id === 'string' && b.id)
    .map((b): ApiBibleChoice => ({
      bibleId: b.id,
      name: String(b.nameLocal || b.name || b.abbreviation || b.id).trim(),
      abbreviation: String(b.abbreviationLocal || b.abbreviation || '').trim().toUpperCase().slice(0, 12) || 'BIBLE',
      language: toLang(b.language?.id)
    }))
    .sort((a, b) => order[a.language] - order[b.language] || a.name.localeCompare(b.name))
}

export interface ApiBiblePassage { verses: VerseText[]; copyright: string }

export class ApiBibleClient {
  private cache = new PassageCache<ApiBiblePassage>()
  private lastKey: string | null = null

  constructor(private getKey: () => string | null, private fetchFn: FetchFn = fetch as unknown as FetchFn) {}

  clear(): void { this.cache.clear() }
  get cacheSize(): number { return this.cache.size }

  private async get(url: string, key: string): Promise<any> {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
    let res: Awaited<ReturnType<FetchFn>>
    try {
      res = await this.fetchFn(url, { headers: { 'api-key': key, accept: 'application/json' }, signal: ctl.signal })
    } catch {
      throw new Error('API.Bible could not be reached (no internet?).')
    } finally { clearTimeout(timer) }
    if (res.status === 401) throw new Error('API.Bible refused the key. Check it in Settings ▸ General.')
    if (res.status === 403) throw new Error('This API.Bible key is not allowed to read that Bible. The publisher may still have to approve your account.')
    if (res.status === 404) throw new Error('API.Bible does not have that passage in this Bible.')
    if (res.status === 429) throw new Error('API.Bible is busy (too many requests). Try again in a minute.')
    if (!res.ok) throw new Error(`API.Bible answered with an error (${res.status}).`)
    return res.json()
  }

  private keyOrThrow(): string {
    const key = this.getKey()
    if (!key) throw new Error('No API.Bible key is saved. Add it in Settings ▸ General.')
    if (key !== this.lastKey) { this.clear(); this.lastKey = key }
    return key
  }

  /** Every Bible this key can read. */
  async bibles(): Promise<ApiBibleChoice[]> {
    return parseBibleList(await this.get(`${API_BIBLE_BASE}/bibles`, this.keyOrThrow()))
  }

  async passage(bibleId: string, ref: ScriptureRef): Promise<ApiBiblePassage> {
    const key = this.keyOrThrow()
    const cacheKey = `${bibleId}|${apiBiblePassageId(ref)}`
    const hit = this.cache.get(cacheKey)
    if (hit) return hit
    const json = await this.get(apiBiblePassageUrl(bibleId, ref), key)
    const verses = splitNumberedVerses(String(json?.data?.content ?? ''), ref)
    if (!verses.length) throw new Error('API.Bible sent no verses for that passage.')
    const p: ApiBiblePassage = { verses, copyright: String(json?.data?.copyright ?? '').replace(/\s+/g, ' ').trim() }
    this.cache.set(cacheKey, p)
    return p
  }
}

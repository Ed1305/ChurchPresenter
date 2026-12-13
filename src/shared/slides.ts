import { bookName } from './books'
import { formatRef } from './verse-detect/parse'
import type { BibleLayout, CustomSlideSet, ServiceItem, Slide, Song, SongVerse, VerseRange, VerseType } from './types'

export const SPLIT_MARK = '[---]'

export const verseLabel = (v: Pick<SongVerse, 'type' | 'number'>) => `${v.type}${v.number}`

export interface OrderCheck { errors: string[]; unused: string[]; order: string[] }

/** Validate a verse order like "V1 C1 V2 C1"; empty order means lyrics order. */
export function checkVerseOrder(verses: SongVerse[], verseOrder: string): OrderCheck {
  const labels = verses.map(verseLabel)
  const tokens = verseOrder.trim().toUpperCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return { errors: [], unused: [], order: labels }
  const errors: string[] = []
  const order: string[] = []
  for (const t of tokens) {
    // "C" alone means C1
    const tag = /^[VCBPIEO]$/.test(t) ? `${t}1` : t
    if (!/^[VCBPIEO]\d+$/.test(tag)) errors.push(`"${t}" is not a verse label (use V1, C1, B1...)`)
    else if (!labels.includes(tag)) errors.push(`${tag} is in the order but there is no such verse`)
    else order.push(tag)
  }
  const unused = labels.filter((l) => !order.includes(l))
  return { errors, unused, order }
}

export function songToSlides(song: Pick<Song, 'verses' | 'verseOrder'>): Slide[] {
  const { order, errors } = checkVerseOrder(song.verses, song.verseOrder)
  const use = errors.length ? song.verses.map(verseLabel) : order
  const byLabel = new Map(song.verses.map((v) => [verseLabel(v), v]))
  const slides: Slide[] = []
  for (const label of use) {
    const v = byLabel.get(label)
    if (!v) continue
    const parts = v.text.split(SPLIT_MARK).map((p) => p.trim()).filter(Boolean)
    // a manual split point wins; otherwise very long verses are split automatically
    const pieces = parts.length > 1 ? parts : autoSplit(parts[0] ?? '')
    pieces.forEach((text) => slides.push({ label, text }))
  }
  return slides
}

export function songFooter(song: Pick<Song, 'title' | 'authors' | 'copyright'>, ccliLicence: string): string[] {
  const lines = [displayTitle(song.title)]
  if (song.authors.length) lines.push(song.authors.join(', '))
  if (song.copyright) lines.push(song.copyright)
  if (ccliLicence) lines.push(`CCLI licence ${ccliLicence}`)
  return lines
}

/** Text inside <angle brackets> is hidden from the on-screen title. */
export const displayTitle = (t: string) => t.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()

export function bibleToSlides(range: VerseRange, layout: BibleLayout, showNumbers: boolean): Slide[] {
  const lang = range.bible.language
  const num = (v: number) => (showNumbers ? `{su}${v}{/su} ` : '')
  const second = range.second
  const secondText = (verse: number) => second?.verses.find((s) => s.verse === verse)?.text
  const label = (v: number) => `${bookName(range.ref.book, lang)} ${range.ref.chapter}:${v}`

  if (layout === 'verse-per-slide' || second) {
    return range.verses.flatMap((v) => {
      const s = secondText(v.verse)
      if (s) return [{ label: label(v.verse), text: `${num(v.verse)}${v.text}\n\n${num(v.verse)}${s}` }]
      // a very long verse (Esther 8:9) is split over two or more slides
      return autoSplit(v.text, { maxChars: MAX_CHARS }).map((t, i) => ({ label: label(v.verse), text: i === 0 ? `${num(v.verse)}${t}` : t }))
    })
  }
  if (layout === 'verse-per-line') {
    // group ~3 verses per slide, one verse per line
    const out: Slide[] = []
    for (let i = 0; i < range.verses.length; i += 3) {
      const g = range.verses.slice(i, i + 3)
      out.push({ label: g.length > 1 ? `${label(g[0].verse)}-${g[g.length - 1].verse}` : label(g[0].verse), text: g.map((v) => `${num(v.verse)}${v.text}`).join('\n') })
    }
    return out
  }
  // continuous: fill slides up to MAX_CHARS. "continuous-whole" never splits a verse;
  // "continuous" may break a verse at a sentence or clause boundary to fill the slide.
  const pieces = range.verses.flatMap((v) =>
    (layout === 'continuous' ? splitSentences(v.text) : [v.text]).map((t, i) => ({ verse: v.verse, text: i === 0 ? `${num(v.verse)}${t}` : t }))
  )
  const out: Slide[] = []
  let cur: typeof pieces = []
  let len = 0
  const flush = () => {
    if (!cur.length) return
    const a = cur[0].verse
    const b = cur[cur.length - 1].verse
    out.push({ label: a !== b ? `${label(a)}-${b}` : label(a), text: cur.map((p) => p.text).join(' ') })
    cur = []
    len = 0
  }
  for (const p of pieces) {
    if (len + p.text.length > MAX_CHARS && cur.length) flush()
    cur.push(p)
    len += p.text.length + 1
  }
  flush()
  return out
}

/** Longest slide text before it is split (at 1080p and the default size this is ~6 lines). */
export const MAX_CHARS = 360
export const MAX_LINES = 8

/** Sentence / clause pieces, keeping punctuation. */
export function splitSentences(text: string): string[] {
  const parts = text.match(/[^.;:!?]+[.;:!?]+["'’”»)]*\s*|[^.;:!?]+$/g) ?? [text]
  return parts.map((p) => p.trim()).filter(Boolean)
}

/**
 * Split text that would not fit on one slide. Line-based text (lyrics) is split into
 * balanced groups of lines; a long paragraph (scripture) is split at sentence or clause
 * boundaries, falling back to words. Short text comes back unchanged.
 */
export function autoSplit(text: string, opts: { maxLines?: number; maxChars?: number } = {}): string[] {
  const maxLines = opts.maxLines ?? MAX_LINES
  const maxChars = opts.maxChars ?? MAX_CHARS * 1.4
  const lines = text.split('\n')
  if (lines.length > maxLines) {
    const n = Math.ceil(lines.length / maxLines)
    const size = Math.ceil(lines.length / n)
    const out: string[] = []
    for (let i = 0; i < lines.length; i += size) out.push(lines.slice(i, i + size).join('\n').trim())
    return out.filter(Boolean)
  }
  if (text.length <= maxChars || lines.length > 1) return [text]
  const n = Math.ceil(text.length / maxChars)
  const target = text.length / n
  let pieces = splitSentences(text)
  if (pieces.length < n) pieces = text.split(/(?<=,)\s+/) // clauses
  if (pieces.length < n) pieces = text.split(/\s+/) // words as a last resort
  const out: string[] = []
  let cur = ''
  for (const p of pieces) {
    if (cur && cur.length + p.length + 1 > target * 1.15 && out.length < n - 1) { out.push(cur); cur = p } else cur = cur ? `${cur} ${p}` : p
  }
  if (cur) out.push(cur)
  return out
}

export function bibleFooter(range: VerseRange): string[] {
  const lines = [`${formatRef(range.ref, range.bible.language)} (${range.bible.abbreviation})`]
  if (range.second) lines[0] += ` / ${formatRef(range.ref, range.second.bible.language)} (${range.second.bible.abbreviation})`
  const rights = [range.bible.copyright, range.second?.bible.copyright].filter((c): c is string => !!c && c.trim().length > 0)
  if (rights.length) lines.push([...new Set(rights)].join(' · '))
  return lines
}

export const customToSlides = (c: Pick<CustomSlideSet, 'slides'>): Slide[] =>
  c.slides.map((text, i) => ({ label: String(i + 1), text }))

export function makeItem(partial: Omit<ServiceItem, 'id' | 'notes' | 'themeId'> & Partial<Pick<ServiceItem, 'notes' | 'themeId'>>, id: string): ServiceItem {
  return { notes: '', themeId: null, ...partial, id }
}

export const VERSE_TYPES: VerseType[] = ['V', 'C', 'B', 'P', 'I', 'E', 'O']

/** Split a pasted block of lyrics into verses. Blank lines separate verses; a line like "Chorus" / "[C1]" sets the type. */
export function parseLyricsBlock(text: string): SongVerse[] {
  const blocks = text.replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean)
  const counts: Record<string, number> = {}
  const header = /^\[?\s*(verse|v|chorus|c|refrain|bridge|b|pont|pre-?chorus|p|intro|i|ending|e|outro|other|o|couplet)\s*(\d*)\s*\]?\s*:?$/i
  const map: Record<string, VerseType> = { verse: 'V', v: 'V', couplet: 'V', chorus: 'C', c: 'C', refrain: 'C', bridge: 'B', b: 'B', pont: 'B', prechorus: 'P', 'pre-chorus': 'P', p: 'P', intro: 'I', i: 'I', ending: 'E', e: 'E', outro: 'E', other: 'O', o: 'O' }
  return blocks.map((block) => {
    const lines = block.split('\n')
    let type: VerseType = 'V'
    let number: number | undefined
    const m = lines[0].trim().match(header)
    if (m) {
      type = map[m[1].toLowerCase().replace(/\s/g, '')] ?? 'V'
      number = m[2] ? Number(m[2]) : undefined
      lines.shift()
    }
    counts[type] = number ?? (counts[type] ?? 0) + 1
    return { type, number: counts[type], text: lines.join('\n').trim() }
  }).filter((v) => v.text)
}

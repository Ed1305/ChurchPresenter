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
    parts.forEach((text) => slides.push({ label, text }))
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
    return range.verses.map((v) => {
      const s = secondText(v.verse)
      return { label: label(v.verse), text: s ? `${num(v.verse)}${v.text}\n\n{it}${s}{/it}` : `${num(v.verse)}${v.text}` }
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
  // continuous: fill slides up to ~360 characters, never splitting a verse
  const out: Slide[] = []
  let cur: typeof range.verses = []
  let len = 0
  const flush = () => {
    if (!cur.length) return
    out.push({ label: cur.length > 1 ? `${label(cur[0].verse)}-${cur[cur.length - 1].verse}` : label(cur[0].verse), text: cur.map((v) => `${num(v.verse)}${v.text}`).join(' ') })
    cur = []
    len = 0
  }
  for (const v of range.verses) {
    if (len + v.text.length > 360 && cur.length) flush()
    cur.push(v)
    len += v.text.length
  }
  flush()
  return out
}

export function bibleFooter(range: VerseRange): string[] {
  const lines = [`${formatRef(range.ref, range.bible.language)} (${range.bible.abbreviation})`]
  if (range.second) lines[0] += ` / ${range.second.bible.abbreviation}`
  if (range.bible.copyright) lines.push(range.bible.copyright)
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

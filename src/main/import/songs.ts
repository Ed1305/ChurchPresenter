// Song importers: OpenLyrics XML (the open standard most programs export, including OpenLP),
// CCLI SongSelect text downloads, and plain text. Pure functions: text in, SongInput out.
import { parseLyricsBlock } from '@shared/slides'
import type { SongInput, SongVerse, VerseType } from '@shared/types'

export class SongImportError extends Error {}

const blank = (title: string): SongInput => ({
  title, alternateTitle: '', verses: [], verseOrder: '', authors: [], copyright: '', ccliNumber: '', comments: '', themeId: null, topics: [], songbook: '', songbookEntry: ''
})

const decode = (s: string) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&')
const text = (s: string) => decode(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
const all = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'gi'))].map((m) => m[1])
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i'))?.[1]

const TYPE: Record<string, VerseType> = { v: 'V', c: 'C', b: 'B', p: 'P', i: 'I', e: 'E', o: 'O' }

/** "v1" -> V1, "c" -> C1, "v1a" -> V1 */
function verseName(n: string): { type: VerseType; number: number } {
  const m = n.trim().toLowerCase().match(/^([a-z])(\d*)/)
  return { type: TYPE[m?.[1] ?? 'v'] ?? 'O', number: m?.[2] ? Number(m[2]) : 1 }
}

export function parseOpenLyrics(xml: string): SongInput {
  if (!/<song\b/i.test(xml) || !/<lyrics\b/i.test(xml)) throw new SongImportError('This is not an OpenLyrics song file.')
  const props = xml.match(/<properties\b[\s\S]*?<\/properties>/i)?.[0] ?? ''
  const titles = all(props, 'title').map(text).filter(Boolean)
  const song = blank(titles[0] ?? 'Untitled')
  song.alternateTitle = titles[1] ?? ''
  song.authors = all(props, 'author').map(text).filter(Boolean)
  song.copyright = text(props.match(/<copyright>([\s\S]*?)<\/copyright>/i)?.[1] ?? '')
  song.ccliNumber = text(props.match(/<ccliNo>([\s\S]*?)<\/ccliNo>/i)?.[1] ?? '')
  song.topics = all(props, 'theme').map(text).filter(Boolean)
  const book = props.match(/<songbook\b[^>]*\/?>/i)?.[0]
  if (book) { song.songbook = decode(attr(book, 'name') ?? ''); song.songbookEntry = attr(book, 'entry') ?? '' }
  const lyrics = xml.match(/<lyrics\b[\s\S]*?<\/lyrics>/i)?.[0] ?? ''
  const verses: SongVerse[] = []
  const seen = new Map<string, SongVerse>()
  for (const m of lyrics.matchAll(/<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi)) {
    const { type, number } = verseName(attr(m[1], 'name') ?? 'v1')
    const body = all(m[2], 'lines').map((l) =>
      decode(l.replace(/<chord\b[^>]*\/>/gi, '').replace(/<chord\b[^>]*>([\s\S]*?)<\/chord>/gi, '$1').replace(/<comment\b[\s\S]*?<\/comment>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''))
        .split('\n').map((x) => x.trim()).join('\n').trim()
    ).filter(Boolean).join('\n[---]\n')
    const key = `${type}${number}`
    const prev = seen.get(key)
    // "v1a", "v1b" parts of one verse are joined with a split point
    if (prev) { prev.text += `\n[---]\n${body}`; continue }
    const v = { type, number, text: body }
    seen.set(key, v)
    verses.push(v)
  }
  song.verses = verses.filter((v) => v.text)
  const order = text(props.match(/<verseOrder>([\s\S]*?)<\/verseOrder>/i)?.[1] ?? '')
  song.verseOrder = order ? order.split(/\s+/).map((n) => { const v = verseName(n); return `${v.type}${v.number}` }).filter((l) => seen.has(l)).join(' ') : ''
  if (!song.verses.length) throw new SongImportError('The song has no words.')
  return song
}

const CCLI_HEADER = /^(verse|chorus|refrain|bridge|pre-?chorus|intro|ending|outro|tag|interlude|misc|vamp|couplet|pont)\s*(\d*)\s*$/i

/** CCLI SongSelect lyrics text download. */
export function parseSongSelectText(raw: string): SongInput {
  const lines = raw.replace(/\r/g, '').split('\n').map((l) => l.trimEnd())
  const first = lines.findIndex((l) => l.trim())
  if (first < 0) throw new SongImportError('The file is empty.')
  const song = blank(lines[first].trim())
  const footerAt = lines.findIndex((l) => /^CCLI Song #/i.test(l.trim()))
  const body = lines.slice(first + 1, footerAt < 0 ? undefined : footerAt)
  // turn SongSelect section headings into the [V1] form parseLyricsBlock understands
  const counts: Record<string, number> = {}
  const map: Record<string, string> = { verse: 'V', couplet: 'V', chorus: 'C', refrain: 'C', bridge: 'B', pont: 'B', prechorus: 'P', 'pre-chorus': 'P', intro: 'I', ending: 'E', outro: 'E' }
  const normal = body.map((l) => {
    const m = l.trim().match(CCLI_HEADER)
    if (!m) return l
    const t = map[m[1].toLowerCase()] ?? 'O'
    counts[t] = m[2] ? Number(m[2]) : (counts[t] ?? 0) + 1
    return `\n[${t}${counts[t]}]`
  }).join('\n')
  song.verses = parseLyricsBlock(normal)
  if (footerAt >= 0) {
    song.ccliNumber = lines[footerAt].replace(/\D+/g, '')
    for (const l of lines.slice(footerAt + 1).map((x) => x.trim()).filter(Boolean)) {
      if (/^(©|copyright)/i.test(l)) song.copyright = l.replace(/^copyright\s*/i, '© ')
      else if (/^(for use|ccli licen[cs]e|note:)/i.test(l)) continue
      else if (!song.authors.length) song.authors = l.split(/\s*\|\s*|,\s*|\s+and\s+/).map((a) => a.trim()).filter(Boolean)
    }
  }
  if (!song.verses.length) throw new SongImportError('No words were found in the file.')
  return song
}

/** Plain text: title from the file name, verses separated by blank lines. */
export function parsePlainText(raw: string, fileName: string): SongInput {
  const song = blank(fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Untitled')
  song.verses = parseLyricsBlock(raw)
  if (!song.verses.length) throw new SongImportError('The file is empty.')
  return song
}

export function parseSongFile(raw: string, fileName: string): SongInput {
  if (/<song\b[\s\S]*<lyrics\b/i.test(raw)) return parseOpenLyrics(raw)
  if (/^CCLI Song #/im.test(raw)) return parseSongSelectText(raw)
  if (/^\s*</.test(raw)) throw new SongImportError('This XML file is not in a song format ChurchPresenter can read.')
  return parsePlainText(raw, fileName)
}

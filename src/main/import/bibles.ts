// Bible file importers. Each turns file contents into a BibleBundle; nothing here touches
// the database or the file system, so they are easy to test.
import { BOOKS, normalize } from '@shared/books'
import { ordinalValue } from '@shared/numbers'
import type { BibleBundle } from '../db/repos'

export type BibleFormat = 'osis' | 'zefania' | 'opensong' | 'beblia' | 'csv' | 'bundle'

export interface ParsedBible {
  bundle: BibleBundle
  verses: number
  warnings: string[]
}

export class ImportError extends Error {}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(n) ? String.fromCodePoint(n) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

/** Plain verse text from XML: footnotes and cross-references removed, other markup unwrapped. */
function cleanXml(s: string): string {
  return decode(
    s
      .replace(/<note\b[^>]*\/>/gi, '')
      .replace(/<note\b[\s\S]*?<\/note>/gi, '')
      .replace(/<(rdg|reference|title|STYLE)\b[\s\S]*?<\/\1>/gi, (m, tag: string) => (tag.toUpperCase() === 'STYLE' ? m.replace(/<[^>]+>/g, '') : ''))
      .replace(/<[^>]+>/g, '')
  ).replace(/\s+/g, ' ').trim()
}

const attr = (tag: string, name: string): string | undefined => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'))
  return m ? (m[2] ?? m[3]) : undefined
}

const OSIS_TO_REF = new Map(BOOKS.map((b) => [b.osis.toLowerCase(), b.ref]))

/** Map a book name ("1 Corinthians", "Jean", "Psaumes", "I Samuel") to its canonical number. */
export function bookRefFromName(name: string): number | null {
  const n = normalize(name).replace(/[.]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!n) return null
  const osis = OSIS_TO_REF.get(n.replace(/\s/g, ''))
  if (osis) return osis
  const words = n.split(' ')
  const ord = words.length > 1 ? ordinalValue(words[0]) : undefined
  const base = (ord ? words.slice(1) : words).join(' ')
  const strip = (x: string) => normalize(x).replace(/^\d\s/, '')
  const hits = BOOKS.filter((b) => b.names.includes(base) || strip(b.en) === base || strip(b.fr) === base)
  const hit = ord ? hits.find((b) => b.num === ord) : hits.find((b) => !b.num)
  return hit?.ref ?? null
}

function emptyBundle(meta: Partial<BibleBundle>): BibleBundle {
  return { name: meta.name ?? 'Imported Bible', abbreviation: meta.abbreviation ?? 'BIB', language: meta.language ?? 'other', copyright: meta.copyright ?? '', books: [] }
}

function finish(bundle: BibleBundle, chapters: Map<number, string[][]>, names: Map<number, string>, warnings: string[]): ParsedBible {
  let verses = 0
  bundle.books = [...chapters.entries()].sort((a, b) => a[0] - b[0]).map(([ref, ch]) => {
    const filled = Array.from(ch, (c) => Array.from(c ?? [], (t) => t ?? ''))
    filled.forEach((c) => c.forEach((t) => { if (t) verses++ }))
    return { ref, name: names.get(ref) ?? BOOKS[ref - 1].en, chapters: filled }
  })
  if (!verses) throw new ImportError('No verses were found. Check that you picked the right format for this file.')
  return { bundle, verses, warnings }
}

function put(chapters: Map<number, string[][]>, ref: number, c: number, v: number, text: string) {
  if (!text || c < 1 || v < 1) return
  const book = chapters.get(ref) ?? []
  book[c - 1] ??= []
  book[c - 1][v - 1] = book[c - 1][v - 1] ? `${book[c - 1][v - 1]} ${text}` : text
  chapters.set(ref, book)
}

const langFrom = (s: string | undefined): BibleBundle['language'] => {
  const l = (s ?? '').toLowerCase()
  if (/^(fr|fre|fra|french|francais)/.test(l)) return 'fr'
  if (/^(en|eng|english)/.test(l)) return 'en'
  return 'other'
}

// ---------------- OSIS ----------------
export function parseOsis(xml: string): ParsedBible {
  const warnings: string[] = []
  const work = xml.match(/<work\b[\s\S]*?<\/work>/i)?.[0] ?? ''
  const bundle = emptyBundle({
    name: cleanXml(work.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '') || undefined,
    abbreviation: attr(xml.match(/<osisText\b[^>]*>/i)?.[0] ?? '', 'osisIDWork'),
    language: langFrom(work.match(/<language[^>]*>([\s\S]*?)<\/language>/i)?.[1] ?? attr(xml.match(/<osisText\b[^>]*>/i)?.[0] ?? '', 'xml:lang')),
    copyright: cleanXml(work.match(/<rights[^>]*>([\s\S]*?)<\/rights>/i)?.[1] ?? '')
  })
  const chapters = new Map<number, string[][]>()
  const unknown = new Set<string>()
  const add = (osisId: string, raw: string) => {
    const id = osisId.trim().split(/\s+/)[0]
    const m = id.match(/^([1-3]?[A-Za-z]+)\.(\d+)\.(\d+)/)
    if (!m) return
    const ref = OSIS_TO_REF.get(m[1].toLowerCase())
    if (!ref) { unknown.add(m[1]); return }
    put(chapters, ref, Number(m[2]), Number(m[3]), cleanXml(raw))
  }
  if (/<verse\b[^>]*\bsID\s*=/i.test(xml)) {
    // milestone verses: <verse sID=".." osisID="Gen.1.1"/> text <verse eID=".."/>
    const re = /<verse\b([^>]*)\/>/gi
    let open: { id: string; from: number } | null = null
    for (let m = re.exec(xml); m; m = re.exec(xml)) {
      const a = m[1]
      if (/\bsID\s*=/i.test(a)) {
        if (open) add(open.id, xml.slice(open.from, m.index))
        open = { id: attr(a, 'osisID') ?? attr(a, 'sID') ?? '', from: m.index + m[0].length }
      } else if (/\beID\s*=/i.test(a) && open) {
        add(open.id, xml.slice(open.from, m.index))
        open = null
      }
    }
  } else {
    const re = /<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi
    for (let m = re.exec(xml); m; m = re.exec(xml)) add(attr(m[1], 'osisID') ?? '', m[2])
  }
  if (unknown.size) warnings.push(`Skipped books that are not in the 66-book canon: ${[...unknown].slice(0, 8).join(', ')}`)
  return finish(bundle, chapters, new Map(), warnings)
}

// ---------------- Zefania ----------------
export function parseZefania(xml: string): ParsedBible {
  const warnings: string[] = []
  const info = xml.match(/<INFORMATION\b[\s\S]*?<\/INFORMATION>/i)?.[0] ?? ''
  const get = (t: string) => cleanXml(info.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i'))?.[1] ?? '')
  const root = xml.match(/<XMLBIBLE\b[^>]*>/i)?.[0] ?? ''
  const bundle = emptyBundle({
    name: get('title') || attr(root, 'biblename') || undefined,
    abbreviation: get('identifier') || undefined,
    language: langFrom(get('language')),
    copyright: get('rights')
  })
  const chapters = new Map<number, string[][]>()
  const names = new Map<number, string>()
  const bookRe = /<BIBLEBOOK\b([^>]*)>([\s\S]*?)<\/BIBLEBOOK>/gi
  for (let b = bookRe.exec(xml); b; b = bookRe.exec(xml)) {
    const num = Number(attr(b[1], 'bnumber'))
    const bname = attr(b[1], 'bname') ?? attr(b[1], 'bsname')
    const ref = num >= 1 && num <= 66 ? num : bname ? bookRefFromName(bname) : null
    if (!ref) { if (num > 66) continue; warnings.push(`Skipped a book called "${bname ?? num}".`); continue }
    if (bname) names.set(ref, bname)
    const chRe = /<CHAPTER\b([^>]*)>([\s\S]*?)<\/CHAPTER>/gi
    for (let c = chRe.exec(b[2]); c; c = chRe.exec(b[2])) {
      const cn = Number(attr(c[1], 'cnumber'))
      const vRe = /<VERS\b([^>]*)>([\s\S]*?)<\/VERS>/gi
      for (let v = vRe.exec(c[2]); v; v = vRe.exec(c[2])) put(chapters, ref, cn, Number(attr(v[1], 'vnumber')), cleanXml(v[2]))
    }
  }
  return finish(bundle, chapters, names, warnings)
}

// ---------------- OpenSong ----------------
export function parseOpenSong(xml: string): ParsedBible {
  const warnings: string[] = []
  const bundle = emptyBundle({})
  const chapters = new Map<number, string[][]>()
  const names = new Map<number, string>()
  const bookRe = /<b\b([^>]*)>([\s\S]*?)<\/b>/gi
  let index = 0
  for (let b = bookRe.exec(xml); b; b = bookRe.exec(xml)) {
    index++
    const bname = attr(b[1], 'n') ?? ''
    const ref = bookRefFromName(bname) ?? (index <= 66 ? index : null)
    if (!ref) { warnings.push(`Skipped a book called "${bname}".`); continue }
    names.set(ref, bname || BOOKS[ref - 1].en)
    const chRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi
    for (let c = chRe.exec(b[2]); c; c = chRe.exec(b[2])) {
      const cn = Number(attr(c[1], 'n'))
      const vRe = /<v\b([^>]*)>([\s\S]*?)<\/v>/gi
      for (let v = vRe.exec(c[2]); v; v = vRe.exec(c[2])) {
        const vn = attr(v[1], 'n') ?? ''
        // "16-17" merged verses: store on the first number
        put(chapters, ref, cn, Number(vn.split('-')[0]), cleanXml(v[2]))
      }
    }
  }
  return finish(bundle, chapters, names, warnings)
}

// ---------------- CSV (books file + verses file) ----------------
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  const s = text.replace(/^﻿/, '')
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++ } else if (ch === '"') q = false
      else cell += ch
    } else if (ch === '"') q = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some((c) => c.trim())) rows.push(row)
      row = []
    } else cell += ch
  }
  row.push(cell)
  if (row.some((c) => c.trim())) rows.push(row)
  return rows
}

export function parseCsvBible(booksCsv: string, versesCsv: string): ParsedBible {
  const warnings: string[] = []
  const idToRef = new Map<string, number>()
  const names = new Map<number, string>()
  parseCsvRows(booksCsv).forEach((r, i) => {
    const [id, , name] = r.map((c) => c.trim())
    if (!id || !/^\d+$/.test(id)) return // header row
    const ref = bookRefFromName(name ?? '') ?? (Number(id) >= 1 && Number(id) <= 66 ? Number(id) : i + 1)
    idToRef.set(id, ref)
    idToRef.set(normalize(name ?? ''), ref)
    names.set(ref, name)
  })
  const chapters = new Map<number, string[][]>()
  let skipped = 0
  for (const r of parseCsvRows(versesCsv)) {
    const [book, ch, vs, ...rest] = r
    if (!/^\d+$/.test((ch ?? '').trim())) continue // header
    const ref = idToRef.get((book ?? '').trim()) ?? idToRef.get(normalize((book ?? '').trim())) ?? bookRefFromName(book ?? '')
    if (!ref) { skipped++; continue }
    put(chapters, ref, Number(ch), Number(vs), rest.join(',').trim())
  }
  if (skipped) warnings.push(`${skipped} verse rows had a book that could not be matched and were skipped.`)
  return finish(emptyBundle({}), chapters, names, warnings)
}

// ---------------- Beblia XML (<bible translation="…"><book number><chapter number><verse number>) ----------------
export function parseBeblia(xml: string): ParsedBible {
  const root = xml.match(/<bible\b[^>]*>/i)?.[0] ?? ''
  const title = attr(root, 'translation') ?? ''
  const lang = /^\s*french|francais|français/i.test(title) ? 'fr' : /^\s*english/i.test(title) ? 'en' : 'other'
  // "French (La Sainte Bible par Louis Segond 1910)" -> "La Sainte Bible par Louis Segond 1910"
  const name = title.match(/\(([^)]+)\)/)?.[1] ?? title
  const bundle = emptyBundle({ name: name || undefined, language: lang, copyright: /public domain/i.test(attr(root, 'status') ?? '') ? 'Public domain' : '' })
  const chapters = new Map<number, string[][]>()
  for (const b of xml.matchAll(/<book\b([^>]*)>([\s\S]*?)<\/book>/gi)) {
    const ref = Number(attr(b[1], 'number'))
    if (!(ref >= 1 && ref <= 66)) continue
    for (const c of b[2].matchAll(/<chapter\b([^>]*)>([\s\S]*?)<\/chapter>/gi)) {
      const cn = Number(attr(c[1], 'number'))
      for (const v of c[2].matchAll(/<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi)) put(chapters, ref, cn, Number(attr(v[1], 'number')), cleanXml(v[2]))
    }
  }
  return finish(bundle, chapters, new Map(), [])
}

/** Guess the format from the file contents (used to pre-select the choice in the dialog). */
export function sniffFormat(head: string): BibleFormat | null {
  if (/<osis\b/i.test(head)) return 'osis'
  if (/<XMLBIBLE\b/i.test(head)) return 'zefania'
  if (/<bible\b/i.test(head) && /<b\s+n=/i.test(head)) return 'opensong'
  if (/<bible\b[^>]*translation=/i.test(head) || (/<bible\b/i.test(head) && /<book\s+number=/i.test(head))) return 'beblia'
  return null
}

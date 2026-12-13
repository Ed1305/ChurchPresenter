// Scripture reference parser for typed search ("Jn 3:16-18", "1 Cor 13.4") and for
// speech transcripts ("turn to John chapter three verse sixteen",
// "ouvrons dans Jean chapitre trois, verset seize", "romains huit vingt-huit").
import { BOOKS, BookDef, NameEntry, SPOKEN_INDEX, TYPED_INDEX, normalize } from '../books'
import { ordinalValue, wordsToDigits } from '../numbers'

export interface ScriptureRef {
  book: number
  chapter: number
  verseFrom?: number
  verseTo?: number
}

export interface RefMatch {
  /** 0 when the book was not spoken (filled later from context) */
  book: number
  /** 0 when the chapter was not spoken (filled later from context) */
  chapter: number
  verseFrom?: number
  verseTo?: number
  confidence: number
  fuzzy: boolean
  /** words of the transcript that produced the match */
  phrase: string
  needs?: 'book' | 'chapter'
}

export type Mode = 'typed' | 'spoken'

const CHAPTER_WORDS = new Set(['chapter', 'chapters', 'chapitre', 'chapitres', 'chap', 'ch'])
const VERSE_WORDS = new Set(['verse', 'verses', 'v', 'vs', 'vv', 'verset', 'versets', 'vers'])
const RANGE_WORDS = new Set(['to', 'through', 'thru', 'till', 'until', '-', 'a', 'au', 'jusqu', 'jusquau'])
const LIST_WORDS = new Set([',', 'and', 'et', '&'])
const FILLER = new Set(['the', 'of', 'in', 'at', 'au', 'le', 'la', 'du', 'de', 'des', 'book', 'livre', 'saint', 'st', 'sainte'])
const COLON = new Set([':', '.'])

const isNum = (t: string | undefined): t is string => t !== undefined && /^\d{1,3}$/.test(t)

/** Normalised token list with number words turned into digits and separators split out. */
export function tokenize(text: string): string[] {
  let s = normalize(text)
  s = s.replace(/'/g, ' ')
  s = s.replace(/(\d)\s*[-–—]\s*(\d)/g, '$1 to $2') // protect digit ranges before hyphens are split
  s = s.replace(/[–—]/g, ' ')
  s = s.replace(/[;!?()"«»“”[\]]/g, ' ')
  s = s.replace(/,/g, ' , ')
  s = wordsToDigits(s)
  s = s.replace(/(\d)\s*([:.])\s*(\d)/g, '$1$2$3')
  s = s.replace(/(?<!\d)[.:]|[.:](?!\d)/g, ' ') // drop full stops / colons that are not between digits
  s = s.replace(/(\d)([:.])(\d)/g, '$1 $2 $3')
  s = s.replace(/(\d+)(er|re|ere|e|eme|st|nd|rd|th)\b/g, (m, d: string, suf: string) =>
    // keep "1er/1st" as ordinal tokens (prefix of numbered books); strip suffix on larger numbers
    Number(d) <= 3 ? m : d
  )
  return s.split(/\s+/).filter(Boolean)
}

function lev(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return dp[b.length]
}

// Common words that sit one edit away from a book name; never fuzzy-match these.
const FUZZY_STOP = new Set(['jeans', 'marks', 'jobs', 'lukes', 'acted', 'actor', 'number', 'jonas', 'judge', 'jules', 'roman', 'romain', 'genes', 'james', 'timothy', 'daniels', 'titles', 'titus'])

interface BookHit { book: BookDef; end: number; fuzzy: boolean }

function matchName(tokens: string[], p: number, entry: NameEntry, mode: Mode): boolean | 'fuzzy' {
  for (let k = 0; k < entry.words.length; k++) if (tokens[p + k] !== entry.words[k]) {
    if (mode === 'spoken' && entry.words.length === 1 && !entry.abbr) {
      const t = tokens[p]
      const w = entry.words[0]
      if (t && w.length >= 5 && t.length >= 5 && !FUZZY_STOP.has(t) && !/\d/.test(t)) {
        const d = lev(t, w)
        if (d <= (w.length >= 8 ? 2 : 1)) return 'fuzzy'
      }
    }
    return false
  }
  return true
}

function findBook(tokens: string[], i: number, mode: Mode): BookHit | null {
  const index = mode === 'typed' ? TYPED_INDEX : SPOKEN_INDEX
  const ord = ordinalValue(tokens[i])
  const tryAt = (p: number, num: 1 | 2 | 3 | undefined): BookHit | null => {
    let fuzzyHit: BookHit | null = null
    for (const entry of index) {
      const m = matchName(tokens, p, entry, mode)
      if (!m) continue
      const numbered = entry.books.filter((b) => b.num)
      const plain = entry.books.find((b) => !b.num)
      let book: BookDef | undefined
      if (num) book = numbered.find((b) => b.num === num)
      else book = plain ?? numbered.find((b) => b.num === 1)
      if (!book) continue
      const hit = { book, end: p + entry.words.length, fuzzy: m === 'fuzzy' }
      if (m === true) return hit
      fuzzyHit ??= hit
    }
    return fuzzyHit
  }
  if (ord) {
    const hit = tryAt(i + 1, ord)
    if (hit && hit.book.num) return hit
  }
  return tryAt(i, undefined)
}

interface Tail { verseFrom?: number; verseTo?: number; end: number }

/** Parses "16", "16 to 18", "16 and 17", "16, 18" starting at tokens[j] (a digit). */
function parseVerses(tokens: string[], j: number): Tail {
  const from = Number(tokens[j])
  let to: number | undefined
  let k = j + 1
  for (;;) {
    const w = tokens[k]
    if (w !== undefined && RANGE_WORDS.has(w)) {
      let n = k + 1
      if (tokens[n] === 'au') n++ // "jusqu'au"
      if (tokens[n] !== undefined && VERSE_WORDS.has(tokens[n])) n++
      if (isNum(tokens[n]) && Number(tokens[n]) > (to ?? from)) { to = Number(tokens[n]); k = n + 1; continue }
    }
    if (w !== undefined && LIST_WORDS.has(w)) {
      let n = k + 1
      if (tokens[n] !== undefined && VERSE_WORDS.has(tokens[n])) n++
      const v = isNum(tokens[n]) ? Number(tokens[n]) : NaN
      if (v > (to ?? from) && v - (to ?? from) <= 6) { to = v; k = n + 1; continue }
    }
    break
  }
  return { verseFrom: from, verseTo: to, end: k }
}

function phraseOf(tokens: string[], a: number, b: number): string {
  return tokens.slice(a, b).join(' ').replace(/ ([:,.]) /g, '$1 ').replace(/ : /g, ':')
}

/** All references found in a piece of text. */
export function parseReferences(text: string, mode: Mode = 'spoken'): RefMatch[] {
  const tokens = tokenize(text)
  const out: RefMatch[] = []
  let i = 0
  while (i < tokens.length) {
    const hit = findBook(tokens, i, mode)
    if (hit) {
      const m = parseAfterBook(tokens, i, hit, mode)
      if (m) { out.push(m.match); i = m.end; continue }
    } else if (mode === 'spoken') {
      const m = parseContextual(tokens, i)
      if (m) { out.push(m.match); i = m.end; continue }
    }
    i++
  }
  return out
}

function parseAfterBook(tokens: string[], start: number, hit: BookHit, mode: Mode): { match: RefMatch; end: number } | null {
  let j = hit.end
  let explicit = false
  let guard = 0
  while (tokens[j] !== undefined && (FILLER.has(tokens[j]) || CHAPTER_WORDS.has(tokens[j])) && guard++ < 3) {
    if (CHAPTER_WORDS.has(tokens[j])) explicit = true
    j++
  }
  if (!isNum(tokens[j])) return null
  const chapter = Number(tokens[j])
  const fuzzyPenalty = hit.fuzzy ? 0.15 : 0
  // single-chapter books (Jude, Philemon, Obadiah, 2-3 John): "Jude 3" means verse 3
  const single = hit.book.chapters === 1
  if (single && chapter > 1 && !(COLON.has(tokens[j + 1] ?? '') || VERSE_WORDS.has(tokens[j + 1] ?? ''))) {
    const tail = parseVerses(tokens, j)
    return {
      match: { book: hit.book.ref, chapter: 1, verseFrom: tail.verseFrom, verseTo: tail.verseTo, confidence: Math.max(0, (mode === 'typed' ? 0.85 : 0.72) - fuzzyPenalty), fuzzy: hit.fuzzy, phrase: phraseOf(tokens, start, tail.end) },
      end: tail.end
    }
  }
  if (chapter < 1 || chapter > hit.book.chapters) return null
  j++

  let sepConf: number | null = null
  let k = j
  if (tokens[k] !== undefined && COLON.has(tokens[k]) && isNum(tokens[k + 1])) { sepConf = 0.9; k++ }
  else {
    let n = k
    if (tokens[n] === ',' ) n++
    if (tokens[n] !== undefined && (tokens[n] === 'au' || tokens[n] === 'and' || tokens[n] === 'et')) n++
    if (tokens[n] !== undefined && VERSE_WORDS.has(tokens[n]) && isNum(tokens[n + 1])) { sepConf = 0.95; k = n + 1 }
    // "Jean 3, 16": the usual French way of writing chapter, verse (Whisper writes it like this too)
    else if (tokens[k] === ',' && isNum(tokens[k + 1])) { sepConf = mode === 'typed' ? 0.85 : 0.8; k++ }
    else if (isNum(tokens[k])) { sepConf = mode === 'typed' ? 0.85 : explicit ? 0.85 : 0.75; }
  }

  if (sepConf !== null) {
    const tail = parseVerses(tokens, k)
    if (tail.verseFrom! < 1) return null
    return {
      match: {
        book: hit.book.ref, chapter, verseFrom: tail.verseFrom, verseTo: tail.verseTo,
        confidence: Math.max(0, sepConf - fuzzyPenalty), fuzzy: hit.fuzzy, phrase: phraseOf(tokens, start, tail.end)
      },
      end: tail.end
    }
  }
  // chapter only: "Psalm 23", "Jean chapitre 3"
  const base = mode === 'typed' ? 0.9 : explicit ? 0.65 : 0.6
  return {
    match: { book: hit.book.ref, chapter, confidence: Math.max(0, base - fuzzyPenalty), fuzzy: hit.fuzzy, phrase: phraseOf(tokens, start, j) },
    end: j
  }
}

/** "verse 18", "au verset 18 à 20", "chapter 4 verse 2" without a book: filled from context. */
function parseContextual(tokens: string[], i: number): { match: RefMatch; end: number } | null {
  const t = tokens[i]
  if (CHAPTER_WORDS.has(t) && isNum(tokens[i + 1])) {
    const chapter = Number(tokens[i + 1])
    let k = i + 2
    if (tokens[k] === ',' ) k++
    if (tokens[k] !== undefined && VERSE_WORDS.has(tokens[k]) && isNum(tokens[k + 1])) {
      const tail = parseVerses(tokens, k + 1)
      return { match: { book: 0, chapter, verseFrom: tail.verseFrom, verseTo: tail.verseTo, confidence: 0.85, fuzzy: false, phrase: phraseOf(tokens, i, tail.end), needs: 'book' }, end: tail.end }
    }
    return null
  }
  if (VERSE_WORDS.has(t) && t !== 'v' && t !== 'vers' && isNum(tokens[i + 1])) {
    const tail = parseVerses(tokens, i + 1)
    return { match: { book: 0, chapter: 0, verseFrom: tail.verseFrom, verseTo: tail.verseTo, confidence: 0.8, fuzzy: false, phrase: phraseOf(tokens, i, tail.end), needs: 'chapter' }, end: tail.end }
  }
  return null
}

/** Typed search box: first reference in the text, or null. */
export function parseTypedReference(text: string): ScriptureRef | null {
  const m = parseReferences(text, 'typed')[0]
  if (!m || m.needs) return null
  return { book: m.book, chapter: m.chapter, verseFrom: m.verseFrom, verseTo: m.verseTo }
}

export function formatRef(r: ScriptureRef, lang: 'en' | 'fr' | string = 'en'): string {
  const b = BOOKS[r.book - 1]
  const name = b ? (lang === 'fr' ? b.fr : b.en) : `Book ${r.book}`
  if (r.verseFrom === undefined) return `${name} ${r.chapter}`
  const vs = r.verseTo && r.verseTo !== r.verseFrom ? `${r.verseFrom}-${r.verseTo}` : `${r.verseFrom}`
  return `${name} ${r.chapter}:${vs}`
}

export const refKey = (r: ScriptureRef): string => `${r.book}:${r.chapter}:${r.verseFrom ?? ''}-${r.verseTo ?? ''}`

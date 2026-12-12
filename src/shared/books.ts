// Canonical 66-book list with English and French names.
// `names` are full spoken/written names (matched in speech and typed search).
// `abbr` are short forms, matched only in typed search (too risky in speech: "is", "am", "so"...).
// Numbered books (1 Samuel, 2 Corinthiens...) share a base name and carry `num`.

export interface BookDef {
  ref: number
  en: string
  fr: string
  osis: string
  chapters: number
  num?: 1 | 2 | 3
  names: string[] // normalised (lower case, no accents), without the number prefix
  abbr: string[]
}

type Row = [ref: number, en: string, fr: string, osis: string, chapters: number, names: string, abbr: string, num?: 1 | 2 | 3]

// names/abbr are '|' separated, already normalised
const ROWS: Row[] = [
  [1, 'Genesis', 'Genèse', 'Gen', 50, 'genesis|genese', 'gen|ge|gn'],
  [2, 'Exodus', 'Exode', 'Exod', 40, 'exodus|exode', 'exod|exo|ex'],
  [3, 'Leviticus', 'Lévitique', 'Lev', 27, 'leviticus|levitique', 'lev|lv|le'],
  [4, 'Numbers', 'Nombres', 'Num', 36, 'numbers|nombres', 'num|nb|nu|nbr'],
  [5, 'Deuteronomy', 'Deutéronome', 'Deut', 34, 'deuteronomy|deuteronome', 'deut|dt|de'],
  [6, 'Joshua', 'Josué', 'Josh', 24, 'joshua|josue', 'josh|jos'],
  [7, 'Judges', 'Juges', 'Judg', 21, 'judges|juges', 'judg|jdg|jg'],
  [8, 'Ruth', 'Ruth', 'Ruth', 4, 'ruth', 'rt|ru'],
  [9, '1 Samuel', '1 Samuel', '1Sam', 31, 'samuel', 'sam|sa|s', 1],
  [10, '2 Samuel', '2 Samuel', '2Sam', 24, 'samuel', 'sam|sa|s', 2],
  [11, '1 Kings', '1 Rois', '1Kgs', 22, 'kings|rois', 'kgs|ki|kin|r', 1],
  [12, '2 Kings', '2 Rois', '2Kgs', 25, 'kings|rois', 'kgs|ki|kin|r', 2],
  [13, '1 Chronicles', '1 Chroniques', '1Chr', 29, 'chronicles|chroniques', 'chron|chr|ch', 1],
  [14, '2 Chronicles', '2 Chroniques', '2Chr', 36, 'chronicles|chroniques', 'chron|chr|ch', 2],
  [15, 'Ezra', 'Esdras', 'Ezra', 10, 'ezra|esdras', 'ezr|esd'],
  [16, 'Nehemiah', 'Néhémie', 'Neh', 13, 'nehemiah|nehemie', 'neh|ne'],
  [17, 'Esther', 'Esther', 'Esth', 10, 'esther', 'esth|est'],
  [18, 'Job', 'Job', 'Job', 42, 'job', 'jb'],
  [19, 'Psalms', 'Psaumes', 'Ps', 150, 'psalms|psalm|psaumes|psaume', 'ps|psa|pss|psm'],
  [20, 'Proverbs', 'Proverbes', 'Prov', 31, 'proverbs|proverb|proverbes|proverbe', 'prov|pro|pr|prv'],
  [21, 'Ecclesiastes', 'Ecclésiaste', 'Eccl', 12, 'ecclesiastes|ecclesiaste|qoheleth|qohelet', 'eccl|ecc|ec|qo'],
  [22, 'Song of Solomon', 'Cantique des cantiques', 'Song', 8, 'song of solomon|song of songs|songs of solomon|cantique des cantiques|cantique', 'song|sos|ct|cant'],
  [23, 'Isaiah', 'Ésaïe', 'Isa', 66, 'isaiah|esaie|isaie', 'isa|is|es'],
  [24, 'Jeremiah', 'Jérémie', 'Jer', 52, 'jeremiah|jeremie', 'jer|jr'],
  [25, 'Lamentations', 'Lamentations', 'Lam', 5, 'lamentations', 'lam|lm'],
  [26, 'Ezekiel', 'Ézéchiel', 'Ezek', 48, 'ezekiel|ezechiel', 'ezek|eze|ez'],
  [27, 'Daniel', 'Daniel', 'Dan', 12, 'daniel', 'dan|dn|da'],
  [28, 'Hosea', 'Osée', 'Hos', 14, 'hosea|osee', 'hos|os'],
  [29, 'Joel', 'Joël', 'Joel', 3, 'joel', 'jl'],
  [30, 'Amos', 'Amos', 'Amos', 9, 'amos', 'am'],
  [31, 'Obadiah', 'Abdias', 'Obad', 1, 'obadiah|abdias', 'obad|ob|ab'],
  [32, 'Jonah', 'Jonas', 'Jonah', 4, 'jonah|jonas', 'jon'],
  [33, 'Micah', 'Michée', 'Mic', 7, 'micah|michee', 'mic|mi'],
  [34, 'Nahum', 'Nahum', 'Nah', 3, 'nahum', 'nah|na'],
  [35, 'Habakkuk', 'Habacuc', 'Hab', 3, 'habakkuk|habacuc', 'hab|ha'],
  [36, 'Zephaniah', 'Sophonie', 'Zeph', 3, 'zephaniah|sophonie', 'zeph|zep|so'],
  [37, 'Haggai', 'Aggée', 'Hag', 2, 'haggai|aggee', 'hag|ag'],
  [38, 'Zechariah', 'Zacharie', 'Zech', 14, 'zechariah|zacharie', 'zech|zec|za'],
  [39, 'Malachi', 'Malachie', 'Mal', 4, 'malachi|malachie', 'mal|ml'],
  [40, 'Matthew', 'Matthieu', 'Matt', 28, 'matthew|matthieu', 'matt|mt|mat'],
  [41, 'Mark', 'Marc', 'Mark', 16, 'mark|marc', 'mk|mrk|mc|mr'],
  [42, 'Luke', 'Luc', 'Luke', 24, 'luke|luc', 'lk|lc|lu'],
  [43, 'John', 'Jean', 'John', 21, 'john|jean', 'jn|jhn|joh'],
  [44, 'Acts', 'Actes', 'Acts', 28, 'acts|actes|acts of the apostles|actes des apotres', 'ac|act'],
  [45, 'Romans', 'Romains', 'Rom', 16, 'romans|romains', 'rom|rm|ro'],
  [46, '1 Corinthians', '1 Corinthiens', '1Cor', 16, 'corinthians|corinthiens', 'cor|co', 1],
  [47, '2 Corinthians', '2 Corinthiens', '2Cor', 13, 'corinthians|corinthiens', 'cor|co', 2],
  [48, 'Galatians', 'Galates', 'Gal', 6, 'galatians|galates', 'gal|ga'],
  [49, 'Ephesians', 'Éphésiens', 'Eph', 6, 'ephesians|ephesiens', 'eph|ep'],
  [50, 'Philippians', 'Philippiens', 'Phil', 4, 'philippians|philippiens', 'phil|php|ph'],
  [51, 'Colossians', 'Colossiens', 'Col', 4, 'colossians|colossiens', 'col'],
  [52, '1 Thessalonians', '1 Thessaloniciens', '1Thess', 5, 'thessalonians|thessaloniciens', 'thess|thes|th', 1],
  [53, '2 Thessalonians', '2 Thessaloniciens', '2Thess', 3, 'thessalonians|thessaloniciens', 'thess|thes|th', 2],
  [54, '1 Timothy', '1 Timothée', '1Tim', 6, 'timothy|timothee', 'tim|ti|tm', 1],
  [55, '2 Timothy', '2 Timothée', '2Tim', 4, 'timothy|timothee', 'tim|ti|tm', 2],
  [56, 'Titus', 'Tite', 'Titus', 3, 'titus|tite', 'tit|tt'],
  [57, 'Philemon', 'Philémon', 'Phlm', 1, 'philemon', 'phlm|phm'],
  [58, 'Hebrews', 'Hébreux', 'Heb', 13, 'hebrews|hebreux', 'heb|he'],
  [59, 'James', 'Jacques', 'Jas', 5, 'james|jacques', 'jas|jm|jc'],
  [60, '1 Peter', '1 Pierre', '1Pet', 5, 'peter|pierre', 'pet|pe|pt|p', 1],
  [61, '2 Peter', '2 Pierre', '2Pet', 3, 'peter|pierre', 'pet|pe|pt|p', 2],
  [62, '1 John', '1 Jean', '1John', 5, 'john|jean', 'jn|jhn|joh', 1],
  [63, '2 John', '2 Jean', '2John', 1, 'john|jean', 'jn|jhn|joh', 2],
  [64, '3 John', '3 Jean', '3John', 1, 'john|jean', 'jn|jhn|joh', 3],
  [65, 'Jude', 'Jude', 'Jude', 1, 'jude', 'jud|jd'],
  [66, 'Revelation', 'Apocalypse', 'Rev', 22, 'revelation|revelations|apocalypse|book of revelation', 'rev|re|ap|apoc']
]

export const BOOKS: BookDef[] = ROWS.map(([ref, en, fr, osis, chapters, names, abbr, num]) => ({
  ref, en, fr, osis, chapters, num,
  names: names.split('|'),
  abbr: abbr.split('|')
}))

export const bookByRef = (ref: number): BookDef | undefined => BOOKS[ref - 1]

export function bookName(ref: number, lang: 'en' | 'fr' | string = 'en'): string {
  const b = bookByRef(ref)
  if (!b) return `Book ${ref}`
  return lang === 'fr' ? b.fr : b.en
}

/** Lower case, strip accents, unify apostrophes. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`´]/g, "'")
}

export interface NameEntry {
  words: string[]
  books: BookDef[] // unnumbered name -> 1 book; numbered base name -> several (resolved by prefix)
  abbr: boolean
}

function buildIndex(includeAbbr: boolean): NameEntry[] {
  const map = new Map<string, NameEntry>()
  for (const b of BOOKS) {
    const add = (n: string, abbr: boolean) => {
      const key = `${abbr ? 'a' : 'n'}:${n}`
      const e = map.get(key) ?? { words: n.split(' '), books: [], abbr }
      if (!e.books.includes(b)) e.books.push(b)
      map.set(key, e)
    }
    b.names.forEach((n) => add(n, false))
    if (includeAbbr) b.abbr.forEach((n) => add(n, true))
  }
  // longest names first so "song of solomon" beats "song", "cantique des cantiques" beats "cantique"
  return [...map.values()].sort((a, b) => b.words.length - a.words.length)
}

export const SPOKEN_INDEX = buildIndex(false)
export const TYPED_INDEX = buildIndex(true)

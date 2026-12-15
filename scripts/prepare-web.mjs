// Builds resources/bibles/web.json.gz (World English Bible, public domain) from the per-book
// JSON in the npm package "world-english-bible" (TehShrike, text from ebible.org/web).
// Usage: node scripts/prepare-web.mjs <path to the package's json folder>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const dir = process.argv[2]
if (!dir) { console.error('usage: prepare-web.mjs <world-english-bible/json>'); process.exit(1) }
// canonical order, as file names in the package
const FILES = ['genesis', 'exodus', 'leviticus', 'numbers', 'deuteronomy', 'joshua', 'judges', 'ruth', '1samuel', '2samuel',
  '1kings', '2kings', '1chronicles', '2chronicles', 'ezra', 'nehemiah', 'esther', 'job', 'psalms', 'proverbs', 'ecclesiastes',
  'songofsolomon', 'isaiah', 'jeremiah', 'lamentations', 'ezekiel', 'daniel', 'hosea', 'joel', 'amos', 'obadiah', 'jonah',
  'micah', 'nahum', 'habakkuk', 'zephaniah', 'haggai', 'zechariah', 'malachi', 'matthew', 'mark', 'luke', 'john', 'acts',
  'romans', '1corinthians', '2corinthians', 'galatians', 'ephesians', 'philippians', 'colossians', '1thessalonians',
  '2thessalonians', '1timothy', '2timothy', 'titus', 'philemon', 'hebrews', 'james', '1peter', '2peter', '1john', '2john',
  '3john', 'jude', 'revelation']
const NAMES = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
  '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs', 'Ecclesiastes',
  'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah',
  'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Matthew', 'Mark', 'Luke', 'John', 'Acts',
  'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians', '1 Thessalonians',
  '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter', '1 John', '2 John',
  '3 John', 'Jude', 'Revelation']
let verses = 0
const books = FILES.map((f, i) => {
  const items = JSON.parse(readFileSync(join(dir, `${f}.json`), 'utf8'))
  const chapters = []
  for (const it of items) {
    if ((it.type !== 'paragraph text' && it.type !== 'line text') || !it.chapterNumber || !it.verseNumber) continue
    const c = (chapters[it.chapterNumber - 1] ??= [])
    const t = String(it.value)
    c[it.verseNumber - 1] = (c[it.verseNumber - 1] ? `${c[it.verseNumber - 1]} ${t}` : t)
  }
  const clean = Array.from(chapters, (c) => Array.from(c ?? [], (t) => (t ?? '').replace(/\s+/g, ' ').trim()))
  clean.forEach((c) => c.forEach((t) => { if (t) verses++ }))
  return { ref: i + 1, name: NAMES[i], chapters: clean }
})
const bundle = { name: 'World English Bible', abbreviation: 'WEB', language: 'en', copyright: 'Public domain', books }
writeFileSync('resources/bibles/web.json.gz', gzipSync(JSON.stringify(bundle), { level: 9 }))
console.log('web', books.length, 'books', verses, 'verses')

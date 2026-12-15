// Builds resources/bibles/asv.json.gz (American Standard Version, 1901, public domain) from the
// files in the npm package "holy-bible" (bibles/asv.json plus indexes/verse-index-map.json).
// The source marks words the translators added with `backtick and apostrophe'; they are shown
// as plain text, as in the other bundled Bibles.
// Usage: node scripts/prepare-asv.mjs <path to the holy-bible package folder>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const dir = process.argv[2]
if (!dir) { console.error('usage: prepare-asv.mjs <holy-bible package folder>'); process.exit(1) }
const NAMES = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
  '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs', 'Ecclesiastes',
  'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah',
  'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Matthew', 'Mark', 'Luke', 'John', 'Acts',
  'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians', '1 Thessalonians',
  '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter', '1 John', '2 John',
  '3 John', 'Jude', 'Revelation']
const text = JSON.parse(readFileSync(join(dir, 'bibles', 'asv.json'), 'utf8'))
const index = JSON.parse(readFileSync(join(dir, 'indexes', 'verse-index-map.json'), 'utf8'))
const books = NAMES.map((name, i) => ({ ref: i + 1, name, chapters: [] }))
let verses = 0
for (const [id, at] of Object.entries(index)) {
  const book = Number(id.slice(0, 2))
  const chapter = Number(id.slice(2, 5))
  const verse = Number(id.slice(5, 8))
  const t = String(text[at] ?? '').replace(/`([^`']*)'/g, '$1').replace(/^\[\]$/, '').replace(/\s+/g, ' ').trim()
  if (!t || book < 1 || book > 66) continue
  const c = (books[book - 1].chapters[chapter - 1] ??= [])
  c[verse - 1] = t
  verses++
}
for (const b of books) b.chapters = Array.from(b.chapters, (c) => Array.from(c ?? [], (t) => t ?? ''))
const bundle = { name: 'American Standard Version', abbreviation: 'ASV', language: 'en', copyright: 'Public domain (American Standard Version, 1901)', books }
writeFileSync('resources/bibles/asv.json.gz', gzipSync(JSON.stringify(bundle), { level: 9 }))
console.log('asv', books.length, 'books', verses, 'verses')

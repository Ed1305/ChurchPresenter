// Converts public-domain Bible JSON (scrollmapper/bible_databases format) into the
// compact gzip bundles the app imports on first run. Usage:
//   node scripts/prepare-bibles.mjs <source.json> <out-name> <Name> <ABBR> <en|fr> "<copyright>"
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const [src, out, name, abbreviation, language, copyright] = process.argv.slice(2)
if (!src || !out) {
  console.error('usage: prepare-bibles.mjs <source.json> <out-name> <Name> <ABBR> <lang> <copyright>')
  process.exit(1)
}
const data = JSON.parse(readFileSync(src, 'utf8'))
const books = data.books.slice(0, 66).map((b, i) => ({
  ref: i + 1,
  name: b.name,
  // chapters[c-1][v-1] = text; brackets mark translator-added words, shown as plain text
  chapters: b.chapters.map((c) => {
    const arr = []
    for (const v of c.verses) arr[v.verse - 1] = String(v.text).replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim()
    return Array.from(arr, (t) => t ?? '')
  })
}))
const bundle = { name, abbreviation, language, copyright, books }
writeFileSync(`resources/bibles/${out}.json.gz`, gzipSync(JSON.stringify(bundle), { level: 9 }))
console.log(out, books.length, 'books')

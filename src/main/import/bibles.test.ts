import { describe, expect, it } from 'vitest'
import { bookRefFromName, parseBeblia, parseCsvBible, parseOsis, parseOpenSong, parseZefania, sniffFormat } from './bibles'

const OSIS_CONTAINER = `<?xml version="1.0"?><osis><osisText osisIDWork="LSG" xml:lang="fr"><header><work osisWork="LSG"><title>Louis Segond 1910</title><language>fr</language><rights>Domaine public</rights></work></header>
<div type="book" osisID="John"><chapter osisID="John.3"><verse osisID="John.3.16">Car Dieu a tant aimé le monde<note type="x">footnote</note> qu&apos;il a donné son Fils unique,</verse>
<verse osisID="John.3.17"><w lemma="x">Dieu</w>, en effet, n'a pas envoyé son Fils.</verse></chapter></div></osisText></osis>`

const OSIS_MILESTONE = `<osis><osisText osisIDWork="KJV"><div type="book" osisID="Gen"><chapter sID="Gen.1"/><verse sID="Gen.1.1" osisID="Gen.1.1"/>In the beginning God created the heaven and the earth.<verse eID="Gen.1.1"/>
<verse sID="Gen.1.2" osisID="Gen.1.2"/>And the earth was without form.<verse eID="Gen.1.2"/><chapter eID="Gen.1"/></div>
<div type="book" osisID="1Cor"><verse sID="1Cor.13.4" osisID="1Cor.13.4"/>Charity suffereth long<verse eID="1Cor.13.4"/></div></osisText></osis>`

const ZEF = `<XMLBIBLE biblename="Segond"><INFORMATION><title>Louis Segond</title><identifier>LSG</identifier><language>FRE</language></INFORMATION>
<BIBLEBOOK bnumber="19" bname="Psaumes"><CHAPTER cnumber="23"><VERS vnumber="1">L'Éternel est mon berger: je ne manquerai de rien.</VERS><VERS vnumber="2">Il me fait reposer dans de verts pâturages,</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>`

const OPENSONG = `<bible><b n="Genesis"><c n="1"><v n="1">In the beginning</v></c></b><b n="1 Jean"><c n="4"><v n="8">Dieu est amour.</v></c></b></bible>`

describe('Bible importers', () => {
  it('reads OSIS with container verses and strips notes', () => {
    const r = parseOsis(OSIS_CONTAINER)
    expect(r.bundle.name).toBe('Louis Segond 1910')
    expect(r.bundle.language).toBe('fr')
    expect(r.bundle.abbreviation).toBe('LSG')
    const john = r.bundle.books.find((b) => b.ref === 43)!
    expect(john.chapters[2][15]).toBe("Car Dieu a tant aimé le monde qu'il a donné son Fils unique,")
    expect(john.chapters[2][16]).toBe("Dieu, en effet, n'a pas envoyé son Fils.")
    expect(r.verses).toBe(2)
  })
  it('reads OSIS milestone verses', () => {
    const r = parseOsis(OSIS_MILESTONE)
    expect(r.bundle.books[0].chapters[0][1]).toBe('And the earth was without form.')
    expect(r.bundle.books.find((b) => b.ref === 46)!.chapters[12][3]).toBe('Charity suffereth long')
  })
  it('reads Zefania', () => {
    const r = parseZefania(ZEF)
    expect(r.bundle.language).toBe('fr')
    expect(r.bundle.books[0].ref).toBe(19)
    expect(r.bundle.books[0].chapters[22][0]).toMatch(/mon berger/)
  })
  it('reads OpenSong and matches French book names', () => {
    const r = parseOpenSong(OPENSONG)
    expect(r.bundle.books.map((b) => b.ref)).toEqual([1, 62])
  })
  it('reads CSV books + verses with quoted commas', () => {
    const books = 'book_id,testament_id,book_name,abbr\n43,2,John,Jn\n'
    const verses = 'book,chapter,verse,text\n43,3,16,"For God so loved the world, that he gave"\n'
    const r = parseCsvBible(books, verses)
    expect(r.bundle.books[0].chapters[2][15]).toBe('For God so loved the world, that he gave')
  })
  it('matches book names', () => {
    expect(bookRefFromName('1 Corinthians')).toBe(46)
    expect(bookRefFromName('I Samuel')).toBe(9)
    expect(bookRefFromName('Psaumes')).toBe(19)
    expect(bookRefFromName('Jean')).toBe(43)
    expect(bookRefFromName('3 John')).toBe(64)
    expect(bookRefFromName('Ésaïe')).toBe(23)
    expect(bookRefFromName('Tobit')).toBeNull()
  })
  it('reads Beblia XML', () => {
    const x = `\uFEFF<?xml version="1.0"?><bible translation="French (La Sainte Bible par Louis Segond 1910)" status="Public Domain"><testament name="New"><book number="43"><chapter number="3"><verse number="16">Car Dieu a tant aimé le monde qu&apos;il a donné son Fils unique,</verse></chapter></book></testament></bible>`
    const r = parseBeblia(x)
    expect(r.bundle.name).toBe('La Sainte Bible par Louis Segond 1910')
    expect(r.bundle.language).toBe('fr')
    expect(r.bundle.books[0].chapters[2][15]).toBe("Car Dieu a tant aimé le monde qu'il a donné son Fils unique,")
    expect(sniffFormat(x)).toBe('beblia')
  })
  it('sniffs formats', () => {
    expect(sniffFormat(OSIS_CONTAINER)).toBe('osis')
    expect(sniffFormat(ZEF)).toBe('zefania')
    expect(sniffFormat(OPENSONG)).toBe('opensong')
  })
  it('rejects a file with no verses', () => {
    expect(() => parseZefania('<XMLBIBLE></XMLBIBLE>')).toThrow(/No verses/)
  })
})

describe('OpenLP Bible import', () => {
  const rows = (verses: number) => ({
    meta: [{ key: 'name', value: 'NIV' }, { key: 'copyright', value: 'Copyright Biblica' }, { key: 'download_source', value: 'BibleGateway' }],
    books: [{ id: 1, book_reference_id: 43, name: 'John' }, { id: 2, book_reference_id: 1, name: 'Genesis' }, { id: 3, book_reference_id: 70, name: 'Tobit' }],
    verses: [
      { book_id: 1, chapter: 3, verse: 16, text: 'For God so loved the world' },
      { book_id: 2, chapter: 1, verse: 1, text: 'In the beginning &amp; <b>then</b>' },
      { book_id: 3, chapter: 1, verse: 1, text: 'skipped' },
      ...Array.from({ length: verses }, (_, i) => ({ book_id: 2, chapter: 2, verse: i + 1, text: `v${i + 1}` }))
    ]
  })
  it('reads books, verses, name and language', async () => {
    const { parseOpenLp } = await import('./bibles')
    const r = parseOpenLp(rows(0))
    expect(r.bundle.name).toBe('NIV')
    expect(r.bundle.abbreviation).toBe('NIV')
    expect(r.bundle.language).toBe('en')
    expect(r.bundle.copyright).toBe('Copyright Biblica')
    expect(r.bundle.books.map((b) => b.ref)).toEqual([1, 43])
    expect(r.bundle.books[1].chapters[2][15]).toBe('For God so loved the world')
    expect(r.bundle.books[0].chapters[0][0]).toBe('In the beginning & then')
    expect(r.verses).toBe(2)
    expect(r.warnings.join(' ')).toMatch(/canon/)
    expect(r.warnings.join(' ')).toMatch(/BibleGateway one chapter at a time/)
  })
  it('does not warn about a whole Bible', async () => {
    const { parseOpenLp } = await import('./bibles')
    expect(parseOpenLp(rows(31100)).warnings.some((w) => /chapter at a time/.test(w))).toBe(false)
  })
})

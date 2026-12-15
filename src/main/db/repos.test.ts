import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openDb } from './index'
import { createRepos } from './repos'
import { seed } from './seed'
import { parseTypedReference } from '@shared/verse-detect/parse'
import { bibleToSlides, songToSlides } from '@shared/slides'

const fresh = () => {
  const repos = createRepos(openDb(':memory:'))
  seed(repos, join(__dirname, '../../../resources/bibles'), () => {})
  return repos
}

describe('repositories (with bundled Bibles)', () => {
  const r = fresh()

  it('seeds themes, songs and both Bibles', () => {
    expect(r.themes.list().length).toBeGreaterThanOrEqual(4)
    expect(r.settings.get().globalThemeId).toBeTruthy()
    expect(r.songs.count()).toBe(4)
    expect(r.bibles.list().map((b) => b.abbreviation).sort()).toEqual(['ASV', 'BSB', 'DBY', 'KJV', 'LSG', 'WEB'])
    const s = r.settings.get()
    const abbr = (id: string | null) => r.bibles.list().find((b) => b.id === id)?.abbreviation
    // Louis Segond + American Standard Version, shown together
    expect([abbr(s.defaultBibleId), abbr(s.secondBibleId), abbr(s.detect.bibleFr), abbr(s.detect.bibleEn), s.dualLanguage]).toEqual(['LSG', 'ASV', 'LSG', 'ASV', true])
    expect(r.bibles.list().find((b) => b.abbreviation === 'ASV')?.copyright).toMatch(/Public domain/)
    expect(r.bibles.list().find((b) => b.abbreviation === 'WEB')?.copyright).toBe('Public domain')
  })

  it('looks up John 3:16 in English and French', () => {
    const s = r.settings.get()
    const ref = parseTypedReference('John 3:16')!
    const en = r.bibles.lookup(s.detect.bibleEn!, ref)
    expect(en.verses[0].text).toMatch(/only begotten Son/)
    const fr = r.bibles.lookup(s.detect.bibleFr!, ref, s.detect.bibleEn)
    expect(fr.verses[0].text).toMatch(/Dieu a tant aimé le monde qu'il a donné son Fils unique/)
    expect(fr.second?.verses[0].text).toMatch(/only begotten Son/)
    expect(fr.label).toBe('Jean 3:16')
  })

  it('caps ranges and rejects verses past the end', () => {
    const id = r.settings.get().defaultBibleId!
    const range = r.bibles.lookup(id, { book: 43, chapter: 3, verseFrom: 35, verseTo: 99 })
    expect(range.verses.at(-1)!.verse).toBe(36)
    expect(() => r.bibles.lookup(id, { book: 43, chapter: 3, verseFrom: 50 })).toThrow(/only has 36 verses/)
  })

  it('finds text with or without accents', () => {
    const fr = r.settings.get().detect.bibleFr!
    expect(r.bibles.searchText(fr, 'vie eternelle').length).toBeGreaterThan(10)
  })

  it('searches songs by title, lyrics and author', () => {
    expect(r.songs.search('grace', 'title')[0].title).toBe('Amazing Grace')
    expect(r.songs.search('ressuscite')[0].title).toBe('À toi la gloire')
    expect(r.songs.search('crosby', 'author')[0].title).toBe('Blessed Assurance')
  })

  it('searches by topic, songbook and CCLI number', () => {
    const base = r.songs.get(r.songs.search('grace', 'title')[0].id)
    r.songs.save({ ...base, topics: ['Grace', 'Classic'], songbook: 'Hymns of Faith', songbookEntry: '12', ccliNumber: '22025' })
    expect(r.songs.search('classic', 'topic')[0].title).toBe('Amazing Grace')
    expect(r.songs.search('faith 12', 'songbook')[0].title).toBe('Amazing Grace')
    expect(r.songs.search('22025', 'ccli')).toHaveLength(1)
    const again = r.songs.get(base.id)
    expect(again.topics).toEqual(['Classic', 'Grace'])
    expect(again.songbookEntry).toBe('12')
  })

  it('manages authors: rename, refuses deleting one in use', () => {
    const a = r.songs.maint('author').find((x) => x.name === 'Fanny Crosby')!
    expect(a.uses).toBe(1)
    r.songs.maintRename('author', a.id, 'Frances Crosby')
    expect(r.songs.search('frances', 'author')[0].title).toBe('Blessed Assurance')
    expect(() => r.songs.maintDelete('author', a.id)).toThrow(/still used/)
  })

  it('reports song usage for CCLI', () => {
    const id = r.songs.search('grace', 'title')[0].id
    r.songs.logUsage(id, 'Amazing Grace'); r.songs.logUsage(id, 'Amazing Grace')
    const rep = r.usage.report('2000-01-01', '2999-01-01')
    expect(rep[0]).toMatchObject({ title: 'Amazing Grace', times: 2 })
    expect(r.usage.clearBefore('2999-01-01')).toBe(2)
  })

  it('builds slides in verse order', () => {
    const s = r.songs.get(r.songs.search('gloire')[0].id)
    expect(songToSlides(s).map((x) => x.label)).toEqual(['V1', 'C1', 'V2', 'C1', 'V3', 'C1'])
  })

  it('makes Bible slides with a second version', () => {
    const s = r.settings.get()
    const range = r.bibles.lookup(s.detect.bibleEn!, { book: 19, chapter: 23 }, s.detect.bibleFr)
    const slides = bibleToSlides(range, 'verse-per-slide', true)
    expect(slides).toHaveLength(6)
    // second version underneath, upright, with its own verse number
    expect(slides[0].text).toMatch(/\n\n\{su\}1\{\/su\} /)
    expect(slides[0].text).not.toMatch(/\{it\}/)
  })

  it('rejects a bad verse order and saves services', () => {
    expect(() => r.songs.save({ title: 'X', alternateTitle: '', verses: [{ type: 'V', number: 1, text: 'a' }], verseOrder: 'V1 C1', authors: [], copyright: '', ccliNumber: '', comments: '', themeId: null })).toThrow(/no such verse/)
    const svc = r.services.save({ id: 'svc1', name: 'Sunday', serviceDate: null, themeId: null, items: [
      { id: 'i1', kind: 'custom', refId: null, title: 'Welcome', notes: '', themeId: null, payload: { slides: [{ label: '1', text: 'Welcome' }], footer: [] } }
    ] })
    expect(svc.items).toHaveLength(1)
    expect(r.services.list()[0].itemCount).toBe(1)
  })

  it('keeps detections for the history panel, newest first, with what was done', () => {
    const base = { language: 'en' as const, phrase: 'john three sixteen', spokenText: 'john three sixteen', confidence: 0.92 }
    r.detections.log({ ...base, id: 'h1', book: 43, chapter: 3, verseFrom: 16, at: Date.UTC(2026, 11, 13, 9) }, null)
    r.detections.log({ ...base, id: 'h2', book: 45, chapter: 8, verseFrom: 28, verseTo: 30, language: 'fr', confidence: 0.8, at: Date.UTC(2026, 11, 13, 10) }, null)
    r.detections.log({ ...base, id: 'h3', book: 19, chapter: 23, at: Date.UTC(2026, 11, 13, 11) }, null)
    r.detections.setAction('h1', 'live')
    const rows = r.detections.recent(10)
    expect(rows.map((x) => x.id)).toEqual(['h3', 'h2', 'h1'])
    expect(rows[1]).toMatchObject({ book: 45, chapter: 8, verseFrom: 28, verseTo: 30, language: 'fr', confidence: 0.8, action: 'none', phrase: 'john three sixteen' })
    expect(rows[0].verseFrom).toBeUndefined() // a whole chapter (Psalm 23)
    expect(rows[2].action).toBe('live')
    expect(r.detections.recent(2)).toHaveLength(2)
  })

  it('never keeps the removed "go live automatically" mode', () => {
    r.settings.set({ detect: { ...r.settings.get().detect, mode: 'auto-live' as never } })
    expect(r.settings.get().detect.mode).toBe('auto-preview')
    r.settings.set({ detect: { ...r.settings.get().detect, mode: 'suggest' } })
    expect(r.settings.get().detect.mode).toBe('suggest')
  })


  it('uses the clean scripture theme in the bundled font for Bible passages', () => {
    const s = r.settings.get()
    expect(s.themeDefaultsVersion).toBe(3)
    const t = r.themes.get(s.scriptureThemeId!)
    expect(t?.name).toBe('Scripture (clean)')
    expect(t?.data.main.family).toBe('Source Sans 3')
    // running the seed again does not add a second copy
    seed(r, join(__dirname, '../../../resources/bibles'), () => {})
    expect(r.themes.list().filter((x) => x.name === 'Scripture (clean)')).toHaveLength(1)
  })

  it('shows whole pictures by default, and remembers "fill the screen"', () => {
    expect(r.settings.get().pictureFit).toBe('whole')
    r.settings.set({ pictureFit: 'fill' })
    expect(r.settings.get().pictureFit).toBe('fill')
    r.settings.set({ pictureFit: 'whole' })
  })

  it('makes the scripture text bigger on a PC that already had the clean theme, unless it was changed', () => {
    const t = r.themes.get(r.settings.get().scriptureThemeId!)!
    expect(t.data.main.size).toBe(96)
    // a PC that got v1 (size 64) before this update
    r.themes.save({ id: t.id, name: t.name, data: { ...t.data, main: { ...t.data.main, size: 64 }, footer: { ...t.data.footer, size: 28 } } })
    r.settings.set({ themeDefaultsVersion: 1 })
    seed(r, join(__dirname, '../../../resources/bibles'), () => {})
    expect(r.themes.get(t.id)!.data.main.size).toBe(96)
    expect(r.themes.get(t.id)!.data.footer.size).toBe(34)
    // a size the operator picked themselves is kept
    r.themes.save({ id: t.id, name: t.name, data: { ...t.data, main: { ...t.data.main, size: 70 } } })
    r.settings.set({ themeDefaultsVersion: 1 })
    seed(r, join(__dirname, '../../../resources/bibles'), () => {})
    expect(r.themes.get(t.id)!.data.main.size).toBe(70)
  })

  it('makes the v2 scripture theme bold and easier to read from far, keeping what was changed', () => {
    const t = r.themes.get(r.settings.get().scriptureThemeId!)!
    expect(t.data.main.weight).toBe(700)
    // the theme as v2 left it on a PC
    const v2 = {
      ...t.data,
      background: { type: 'gradient' as const, from: '#10203d', to: '#03070f', direction: 'vertical' as const },
      main: { ...t.data.main, size: 88, weight: 600, bold: false, lineSpacing: 6, shadow: { on: true, color: '#000000', size: 3 } },
      footer: { ...t.data.footer, color: '#c9d3e6' }
    }
    r.themes.save({ id: t.id, name: t.name, data: v2 })
    r.settings.set({ themeDefaultsVersion: 2 })
    seed(r, join(__dirname, '../../../resources/bibles'), () => {})
    const up = r.themes.get(t.id)!.data
    expect([up.main.size, up.main.weight, up.main.lineSpacing, up.main.shadow.size, up.footer.color]).toEqual([96, 700, 10, 4, '#e1e8f5'])
    expect(up.background).toMatchObject({ from: '#0b1a33' })
    // a colour the operator picked is kept
    r.themes.save({ id: t.id, name: t.name, data: { ...v2, main: { ...v2.main, color: '#ffeeaa' }, footer: { ...v2.footer, color: '#ff0000' } } })
    r.settings.set({ themeDefaultsVersion: 2 })
    seed(r, join(__dirname, '../../../resources/bibles'), () => {})
    expect(r.themes.get(t.id)!.data.footer.color).toBe('#ff0000')
    expect(r.themes.get(t.id)!.data.main.color).toBe('#ffeeaa')
    expect(r.themes.get(t.id)!.data.main.weight).toBe(700)
  })

  it('switches English to the American Standard Version only where it was still one the app picked', () => {
    const list = r.bibles.list()
    const id = (a: string) => list.find((b) => b.abbreviation === a)!.id
    const s = r.settings.get()
    r.settings.set({ bibleDefaultsVersion: 2, secondBibleId: id('BSB'), detect: { ...s.detect, bibleEn: id('KJV') } })
    seed(r, join(__dirname, '../../../resources/bibles'), () => {})
    let after = r.settings.get()
    expect(after.secondBibleId).toBe(id('ASV'))
    expect(after.detect.bibleEn).toBe(id('KJV'))
    expect(after.bibleDefaultsVersion).toBe(4)
    // a PC that had the WEB from v3
    r.settings.set({ bibleDefaultsVersion: 3, secondBibleId: id('WEB'), detect: { ...after.detect, bibleEn: id('WEB') } })
    seed(r, join(__dirname, '../../../resources/bibles'), () => {})
    after = r.settings.get()
    expect([after.secondBibleId, after.detect.bibleEn]).toEqual([id('ASV'), id('ASV')])
  })

  it('keeps every passage that went live, newest first, so it can be shown again', () => {
    const item = (title: string) => ({ id: title, kind: 'bible' as const, refId: null, title, notes: '', themeId: null, payload: { slides: [{ label: 'v1', text: title }], footer: [] } })
    r.shown.clear()
    r.shown.log(item('Jean 3:16 (LSG / ASV)'), new Date('2026-12-15T09:00:00Z'))
    r.shown.log(item('Psaumes 23:1-6 (LSG / ASV)'), new Date('2026-12-15T09:05:00Z'))
    r.shown.log({ ...item('A song'), kind: 'song' }, new Date('2026-12-15T09:06:00Z'))
    expect(r.shown.recent().map((x) => x.title)).toEqual(['Psaumes 23:1-6 (LSG / ASV)', 'Jean 3:16 (LSG / ASV)'])
    // read again: moves to the top, no second copy
    r.shown.log(item('Jean 3:16 (LSG / ASV)'), new Date('2026-12-15T09:10:00Z'))
    const rows = r.shown.recent()
    expect(rows.map((x) => x.title)).toEqual(['Jean 3:16 (LSG / ASV)', 'Psaumes 23:1-6 (LSG / ASV)'])
    expect(rows[0].item.payload.slides[0].text).toBe('Jean 3:16 (LSG / ASV)')
    r.shown.remove(rows[1].id)
    expect(r.shown.recent()).toHaveLength(1)
  })

  it('keeps only the reference of an online (ESV) passage, not its text', () => {
    r.shown.clear()
    const ref = { book: 43, chapter: 3, verseFrom: 16 }
    r.shown.log({ id: 'x', kind: 'bible', refId: null, title: 'Jean 3:16 (LSG / ESV)', notes: '', themeId: null,
      payload: { slides: [{ label: 'v16', text: 'placeholder' }], footer: [], bibleRef: ref, bibleId: 'lsg', secondBibleId: 'online:esv', online: true } })
    const [row] = r.shown.recent()
    expect(row.item.payload.slides).toEqual([])
    expect([row.item.payload.bibleRef, row.item.payload.secondBibleId]).toEqual([ref, 'online:esv'])
  })

  it('moves the app’s own server off OBS’s port 4455 at start-up', () => {
    r.settings.set({ lan: { ...r.settings.get().lan, port: 4455 } })
    seed(r, join(__dirname, '../../../resources/bibles'), () => {})
    expect(r.settings.get().lan.port).toBe(4316)
  })
})

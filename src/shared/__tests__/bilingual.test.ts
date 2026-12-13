import { describe, expect, it } from 'vitest'
import { VerseDetector } from '../verse-detect/detector'
import { frenchFirst, pairFor } from '../verse-detect/pair'
import { bibleToSlides } from '../slides'
import type { VerseRange } from '../types'

const settings = (dual: boolean) => ({ dualLanguage: dual, defaultBibleId: 'LSG', detect: { bibleFr: 'LSG', bibleEn: 'BSB' } }) as Parameters<typeof pairFor>[1]

describe('French on top, English underneath', () => {
  it('pairs every detected verse French first, whichever language was heard', () => {
    expect(pairFor('fr', settings(true))).toEqual({ bibleId: 'LSG', secondId: 'BSB' })
    expect(pairFor('en', settings(true))).toEqual({ bibleId: 'LSG', secondId: 'BSB' })
  })

  it('shows only the spoken language when both languages are off', () => {
    expect(pairFor('en', settings(false))).toEqual({ bibleId: 'BSB', secondId: null })
    expect(pairFor('fr', settings(false))).toEqual({ bibleId: 'LSG', secondId: null })
  })

  it('puts French on top for passages picked by hand too', () => {
    const fr = { id: 'LSG', language: 'fr' as const }
    const en = { id: 'BSB', language: 'en' as const }
    expect(frenchFirst(en, fr, true)).toEqual(['LSG', 'BSB'])
    expect(frenchFirst(fr, en, true)).toEqual(['LSG', 'BSB'])
    expect(frenchFirst(en, fr, false)).toEqual(['BSB', 'LSG'])
    expect(frenchFirst(en, null, true)).toEqual(['BSB', null])
  })

  it('stacks each verse: French, then English underneath, one verse per slide', () => {
    const range = {
      bible: { id: 'LSG', name: 'Louis Segond', abbreviation: 'LSG', language: 'fr', copyright: '' },
      ref: { book: 43, chapter: 3, verseFrom: 16, verseTo: 17 }, label: 'Jean 3:16-17',
      verses: [{ book: 43, chapter: 3, verse: 16, text: 'Car Dieu a tant aimé le monde' }, { book: 43, chapter: 3, verse: 17, text: 'Dieu, en effet, n’a pas envoyé' }],
      second: { bible: { id: 'BSB', name: 'Berean Standard Bible', abbreviation: 'BSB', language: 'en', copyright: '' }, verses: [{ book: 43, chapter: 3, verse: 16, text: 'For God so loved the world' }, { book: 43, chapter: 3, verse: 17, text: 'For God did not send' }] }
    } as VerseRange
    const slides = bibleToSlides(range, 'continuous', false)
    expect(slides).toHaveLength(2)
    expect(slides[0].text.indexOf('Car Dieu')).toBeLessThan(slides[0].text.indexOf('For God so loved'))
    expect(slides[1].text).toMatch(/envoyé[\s\S]*For God did not send/)
  })

  it('shows the English upright (not italic) with its own verse number', () => {
    const range = {
      bible: { id: 'LSG', name: 'Louis Segond', abbreviation: 'LSG', language: 'fr', copyright: '' },
      ref: { book: 41, chapter: 1, verseFrom: 13, verseTo: 13 }, label: 'Marc 1:13',
      verses: [{ book: 41, chapter: 1, verse: 13, text: 'où il passa quarante jours' }],
      second: { bible: { id: 'BSB', name: 'Berean Standard Bible', abbreviation: 'BSB', language: 'en', copyright: '' }, verses: [{ book: 41, chapter: 1, verse: 13, text: 'and He was there for forty days' }] }
    } as VerseRange
    const [slide] = bibleToSlides(range, 'verse-per-slide', true)
    expect(slide.text).toBe('{su}13{/su} où il passa quarante jours\n\n{su}13{/su} and He was there for forty days')
    expect(slide.text).not.toContain('{it}')
  })
})

describe('one microphone, preacher in French and translator in English', () => {
  const detector = () => { let t = 1_000_000; let n = 0; const d = new VerseDetector({ now: () => t, idFactory: () => `id${n++}` }); return { d, later: (ms: number) => { t += ms } } }

  it('queues the verse once when the translator repeats it in English', () => {
    const { d, later } = detector()
    const fr = d.feed('Ouvrons nos Bibles dans Jean chapitre trois verset seize')
    later(4000)
    const en = d.feed('Let us open our Bibles to John chapter three verse sixteen')
    expect(fr).toHaveLength(1)
    expect(fr[0]).toMatchObject({ book: 43, chapter: 3, verseFrom: 16, language: 'fr' })
    expect(en).toHaveLength(0)
  })

  it('also works when the English comes first', () => {
    const { d, later } = detector()
    expect(d.feed('Romans chapter eight verse twenty eight')).toHaveLength(1)
    later(3000)
    expect(d.feed('Romains chapitre huit verset vingt-huit')).toHaveLength(0)
  })

  it('still picks up a new verse in either language', () => {
    const { d, later } = detector()
    expect(d.feed('Jean chapitre trois verset seize')).toHaveLength(1)
    later(5000)
    expect(d.feed('John chapter three verse sixteen')).toHaveLength(0)
    later(20000)
    const next = d.feed('Romains huit vingt-huit')
    expect(next).toHaveLength(1)
    expect(next[0]).toMatchObject({ book: 45, chapter: 8, verseFrom: 28 })
  })
})

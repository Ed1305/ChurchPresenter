import { describe, expect, it } from 'vitest'
import { autoSplit, bibleToSlides, songToSlides } from '../slides'
import type { VerseRange } from '../types'

const range = (texts: string[]): VerseRange => ({
  bible: { id: 'b', name: 'T', abbreviation: 'T', language: 'en', copyright: '' },
  ref: { book: 43, chapter: 3, verseFrom: 1, verseTo: texts.length }, label: 'John 3:1',
  verses: texts.map((text, i) => ({ book: 43, chapter: 3, verse: i + 1, text }))
})
const long = 'And the king said, Let it be done. '.repeat(18).trim()

describe('slide splitting', () => {
  it('leaves short text alone', () => expect(autoSplit('Amazing grace')).toEqual(['Amazing grace']))
  it('splits long lyrics into balanced line groups', () => {
    const t = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join('\n')
    expect(autoSplit(t).map((x) => x.split('\n').length)).toEqual([6, 6])
  })
  it('splits a long verse at sentence boundaries', () => {
    const parts = autoSplit(long, { maxChars: 360 })
    expect(parts.length).toBe(2)
    expect(parts.every((p) => p.endsWith('.'))).toBe(true)
    expect(parts.join(' ')).toBe(long)
  })
  it('respects a manual split point instead of auto-splitting', () => {
    const s = songToSlides({ verseOrder: '', verses: [{ type: 'V', number: 1, text: 'a\nb\n[---]\nc' }] })
    expect(s.map((x) => x.text)).toEqual(['a\nb', 'c'])
  })
  it('continuous layouts: whole verses vs split verses', () => {
    const r = range([long, 'Short verse two.', 'Short verse three.'])
    const whole = bibleToSlides(r, 'continuous-whole', false)
    const split = bibleToSlides(r, 'continuous', false)
    expect(whole[0].text).toBe(long)
    expect(split.length).toBeGreaterThanOrEqual(2)
    expect(split.every((s) => s.text.length <= 400)).toBe(true)
  })
  it('verse-per-slide splits a very long verse', () => {
    const s = bibleToSlides(range([long]), 'verse-per-slide', true)
    expect(s.length).toBe(2)
    expect(s[0].text.startsWith('{su}1{/su}')).toBe(true)
  })
})

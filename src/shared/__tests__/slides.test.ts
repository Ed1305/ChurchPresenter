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

import { renderTags, safeTag, setCustomTags } from '../tags'
describe('formatting tags', () => {
  it('escapes HTML and renders known tags', () => {
    expect(renderTags('<b>x</b> {st}bold{/st}')).toBe('&lt;b&gt;x&lt;/b&gt; <strong>bold</strong>')
  })
  it('accepts simple custom tags and rejects unsafe ones', () => {
    expect(safeTag({ tag: 'cy', description: 'Cyan', open: '<span style="color:#00ffff">', close: '</span>' })).toBe(true)
    expect(safeTag({ tag: 'x', description: '', open: '<img src=x onerror=alert(1)>', close: '' })).toBe(false)
    expect(safeTag({ tag: 'y', description: '', open: '<span style="background:url(http://x)">', close: '</span>' })).toBe(false)
    setCustomTags([{ tag: 'cy', description: 'Cyan', open: '<span style="color:#00ffff">', close: '</span>' }])
    expect(renderTags('{cy}hi{/cy}')).toBe('<span style="color:#00ffff">hi</span>')
    setCustomTags([])
    expect(renderTags('{cy}hi{/cy}')).toBe('{cy}hi{/cy}')
  })
})

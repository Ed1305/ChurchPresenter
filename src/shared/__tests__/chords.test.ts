import { describe, expect, it } from 'vitest'
import { chordLines, chordRow, hasChords, stripChords, transposeChord } from '../chords'

describe('chords', () => {
  it('strips chords for the projector', () => {
    expect(stripChords('[G]Amazing [C]grace how [G]sweet')).toBe('Amazing grace how sweet')
    expect(hasChords('no chords [here]')).toBe(false)
  })
  it('transposes', () => {
    expect(transposeChord('G', 2)).toBe('A')
    expect(transposeChord('F#m7', 1)).toBe('Gm7')
    expect(transposeChord('Bb/D', 2)).toBe('C/E')
    expect(transposeChord('E', -1)).toBe('D#')
  })
  it('places chords over words', () => {
    const [l] = chordLines('[G]Amazing [C]grace', 0)
    expect(l.words).toBe('Amazing grace')
    expect(chordRow(l)).toBe('G       C')
    expect(chordRow(chordLines('[G]Amazing [C]grace', 2)[0])).toBe('A       D')
  })
})

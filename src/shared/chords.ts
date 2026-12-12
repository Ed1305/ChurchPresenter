// Chords written inline in lyrics, ChordPro style: "[G]Amazing [C]grace". The projector never
// shows them; the band's chord view shows them above the words and can transpose.

const CHORD = /\[([A-G][#b]?[^\]\s]{0,8}(?:\/[A-G][#b]?)?)\]/g
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const INDEX: Record<string, number> = {}
SHARPS.forEach((n, i) => { INDEX[n] = i })
FLATS.forEach((n, i) => { INDEX[n] = i })

export const hasChords = (text: string) => new RegExp(CHORD.source).test(text)
export const stripChords = (text: string) => text.replace(CHORD, '').replace(/ {2,}/g, ' ')

function transposeNote(note: string, steps: number, preferFlats: boolean): string {
  const i = INDEX[note]
  if (i === undefined) return note
  const n = (((i + steps) % 12) + 12) % 12
  return (preferFlats ? FLATS : SHARPS)[n]
}

/** "G", "F#m7", "Bb/D" moved by `steps` semitones. */
export function transposeChord(chord: string, steps: number): string {
  if (!steps) return chord
  const flats = /^[A-G]b/.test(chord)
  return chord.replace(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/, (_, root: string, rest: string, bass?: string) =>
    `${transposeNote(root, steps, flats)}${rest}${bass ? `/${transposeNote(bass, steps, flats)}` : ''}`)
}

export interface ChordLine { chords: { at: number; chord: string }[]; words: string }

/** Split each line into its words and the chords with their character positions. */
export function chordLines(text: string, steps = 0): ChordLine[] {
  return text.split('\n').map((line) => {
    const chords: ChordLine['chords'] = []
    let words = ''
    let last = 0
    for (const m of line.matchAll(CHORD)) {
      words += line.slice(last, m.index)
      chords.push({ at: words.length, chord: transposeChord(m[1], steps) })
      last = (m.index ?? 0) + m[0].length
    }
    words += line.slice(last)
    return { chords, words }
  })
}

/** Monospace chord line placed over the words ("G       C"). */
export function chordRow(line: ChordLine): string {
  let row = ''
  for (const c of line.chords) {
    const at = Math.max(c.at, row.length ? row.length + 1 : 0)
    row = row.padEnd(at, ' ') + c.chord
  }
  return row
}

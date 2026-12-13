import { describe, expect, it } from 'vitest'
import { wordsToDigits } from '../numbers'
import { formatRef, parseReferences, parseTypedReference } from '../verse-detect/parse'
import { VerseDetector, guessLanguage } from '../verse-detect/detector'

const first = (t: string, mode: 'typed' | 'spoken' = 'spoken') => {
  const m = parseReferences(t, mode)[0]
  return m ? formatRef(m) + (m.needs ? `?${m.needs}` : '') : null
}

describe('number words', () => {
  it.each([
    ['three sixteen', '3 16'],
    ['twenty eight', '28'],
    ['one hundred and nineteen', '119'],
    ['a hundred fifty', 'a 150'],
    ['trois seize', '3 16'],
    ['vingt-huit', '28'],
    ['vingt et un', '21'],
    ['soixante-dix', '70'],
    ['soixante et onze', '71'],
    ['soixante dix sept', '77'],
    ['quatre-vingts', '80'],
    ['quatre-vingt-dix-neuf', '99'],
    ['cent dix neuf', '119'],
    ['cent cinquante', '150'],
    ['septante', '70'],
    ['nonante neuf', '99'],
    ['dix-sept', '17'],
    ['un verset magnifique', 'un verset magnifique'],
    ['chapitre un verset deux', 'chapitre 1 verset 2']
  ])('%s -> %s', (input, out) => expect(wordsToDigits(input)).toBe(out))
})

describe('typed references', () => {
  it.each([
    ['John 3:16', 'John 3:16'],
    ['jn 3:16-18', 'John 3:16-18'],
    ['Gen 1:1-12', 'Genesis 1:1-12'],
    ['1 Cor 13:4-7', '1 Corinthians 13:4-7'],
    ['Jean 3.16', 'John 3:16'],
    ['ps 23', 'Psalms 23'],
    ['Rom 8:28,29', 'Romans 8:28-29'],
    ['1 jn 4:8', '1 John 4:8'],
    ['Jude 3', 'Jude 1:3'],
    ['Apocalypse 21:4', 'Revelation 21:4'],
    ['Ésaïe 53:5', 'Isaiah 53:5'],
    ['song of solomon 2:4', 'Song of Solomon 2:4']
  ])('%s', (input, out) => expect(first(input, 'typed')).toBe(out))

  it('rejects impossible chapters', () => {
    expect(parseTypedReference('John 30:1')).toBeNull()
    expect(parseTypedReference('hello world')).toBeNull()
  })
})

describe('spoken references (English)', () => {
  it.each([
    ['Turn with me to John chapter three verse sixteen', 'John 3:16'],
    ['John three sixteen says for God so loved the world', 'John 3:16'],
    ['Romans eight twenty eight', 'Romans 8:28'],
    ['first Corinthians thirteen four to seven', '1 Corinthians 13:4-7'],
    ['Second Timothy chapter three verses sixteen and seventeen', '2 Timothy 3:16-17'],
    ['Psalm one hundred and nineteen verse one hundred and five', 'Psalms 119:105'],
    ['the book of Revelation chapter twenty one verse four', 'Revelation 21:4'],
    ['Isaiah 53:5 tells us', 'Isaiah 53:5'],
    ['first John one nine', '1 John 1:9'],
    ['Phillipians four thirteen', 'Philippians 4:13'],
    ['verse eighteen', 'Genesis 1:18?chapter']
  ])('%s', (input, out) => {
    const got = first(input)
    if (out.endsWith('?chapter')) expect(got?.endsWith('?chapter')).toBe(true)
    else expect(got).toBe(out)
  })

  it('ignores a book name with no number', () => {
    expect(parseReferences('in the gospel of John we see love', 'spoken')).toHaveLength(0)
    expect(parseReferences('I mark the time', 'spoken')).toHaveLength(0)
  })
})

describe('spoken references (French)', () => {
  it.each([
    ['Ouvrons nos Bibles dans Jean chapitre trois, verset seize', 'John 3:16'],
    ['Romains huit vingt-huit', 'Romans 8:28'],
    ['premier Corinthiens treize, versets quatre à sept', '1 Corinthians 13:4-7'],
    ['Psaume vingt-trois', 'Psalms 23'],
    ['Ésaïe cinquante-trois verset cinq', 'Isaiah 53:5'],
    ['deuxième Timothée trois seize', '2 Timothy 3:16'],
    ['Apocalypse vingt et un verset quatre', 'Revelation 21:4'],
    ['Matthieu chapitre cinq versets trois jusqu’au douze', 'Matthew 5:3-12'],
    ['Psaume quatre-vingt-onze verset un', 'Psalms 91:1'],
    ['Hébreux onze verset un', 'Hebrews 11:1'],
    ['Philippiens quatre treize', 'Philippians 4:13'],
    ['Jean 3 un verset magnifique', 'John 3']
  ])('%s', (input, out) => expect(first(input)).toBe(out))
})

describe('VerseDetector', () => {
  const make = () => {
    let t = 0
    let n = 0
    const d = new VerseDetector({ now: () => t, idFactory: () => `id${n++}` })
    return { d, tick: (ms: number) => (t += ms) }
  }

  it('detects and de-duplicates overlapping windows', () => {
    const { d, tick } = make()
    expect(d.feed('turn to John chapter three verse sixteen')).toHaveLength(1)
    tick(2000)
    expect(d.feed('John chapter three verse sixteen for God so loved')).toHaveLength(0)
  })

  it('carries context across segments', () => {
    const { d, tick } = make()
    expect(d.feed('let us go to Romans chapter eight')).toHaveLength(0) // chapter only: below threshold
    tick(3000)
    const r = d.feed('and look at verse twenty eight')
    expect(r).toHaveLength(1)
    expect(formatRef(r[0])).toBe('Romans 8:28')
  })

  it('drops context after it expires', () => {
    const { d, tick } = make()
    d.feed('Romans chapter eight')
    tick(60_000)
    expect(d.feed('verse twenty eight')).toHaveLength(0)
  })

  it('marks a widening range as superseding', () => {
    const { d, tick } = make()
    const a = d.feed('John three sixteen')
    tick(4000)
    const b = d.feed('John three sixteen to eighteen')
    expect(b).toHaveLength(1)
    expect(b[0].supersedes).toBe(a[0].id)
  })

  it('reports the language', () => {
    const { d } = make()
    expect(d.feed('Lisons dans Jean chapitre trois verset seize')[0].language).toBe('fr')
    expect(guessLanguage('let us read the word of God in John')).toBe('en')
  })
})

describe('French chapter, verse written with a comma', () => {
  const one = (t: string) => new VerseDetector().feed(t, 'fr').map((d) => [d.book, d.chapter, d.verseFrom, d.verseTo])
  it('reads "Jean 3, 16" as John 3:16', () => expect(one('Jean 3, 16')).toEqual([[43, 3, 16, undefined]]))
  it('reads "1 Corinthiens 13, 4 à 7" as a range', () => expect(one('1 Corinthiens 13, 4 à 7')).toEqual([[46, 13, 4, 7]]))
  it('reads "Ésaïe 53, 5"', () => expect(one('Ésaïe 53, 5')).toEqual([[23, 53, 5, undefined]]))
})

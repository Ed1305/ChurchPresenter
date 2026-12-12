// Spoken number words (English and French, including Belgian/Swiss/Central-African
// septante, huitante, octante, nonante) -> digits, keeping separate numbers separate:
//   "john three sixteen"          -> "john 3 16"
//   "jean chapitre trois verset seize" -> "jean chapitre 3 verset 16"
//   "psaume cent dix neuf"         -> "psaume 119"
//   "romains huit vingt-huit"      -> "romains 8 28"
//   "quatre-vingt-dix-neuf"        -> "99"
// Input must already be normalised (lower case, no accents).

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  zero_fr: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9
}
// "six" is shared EN/FR (6) and already in UNITS
const TEENS: Record<string, number> = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
  dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16
}
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
  septante: 70, huitante: 80, octante: 80, nonante: 90
}
const HUNDRED = new Set(['hundred', 'cent', 'cents'])

type Kind = 'unit' | 'teen' | 'ten' | 'hundred'
function kindOf(w: string): { kind: Kind; value: number } | null {
  if (w in UNITS) return { kind: 'unit', value: UNITS[w] }
  if (w in TEENS) return { kind: 'teen', value: TEENS[w] }
  if (w in TENS) return { kind: 'ten', value: TENS[w] }
  if (HUNDRED.has(w)) return { kind: 'hundred', value: 100 }
  return null
}

export const isNumberWord = (w: string): boolean => kindOf(w) !== null

/**
 * Parse one number starting at tokens[i]. Stops where a new, separate number must begin
 * ("three sixteen" is 3 then 16; "trois seize" is 3 then 16; "soixante seize" is 76).
 */
export function parseNumberAt(tokens: string[], i: number): { value: number; next: number } | null {
  const first = tokens[i] !== undefined ? kindOf(tokens[i]) : null
  if (!first) return null
  let hundreds = 0 // committed hundreds part
  let rest = 0 // 0..99 part
  let last: Kind | null = null
  let lastWord = ''
  let j = i
  while (j < tokens.length) {
    let w = tokens[j]
    // connectors inside one number: "one hundred and fifty", "vingt et un", "soixante et onze"
    if ((w === 'and' || w === 'et') && j + 1 < tokens.length && last !== null) {
      const nk = kindOf(tokens[j + 1])
      const okEn = w === 'and' && last === 'hundred' && nk && nk.kind !== 'hundred'
      const okFr = w === 'et' && last === 'ten' && rest % 10 === 0 && (tokens[j + 1] === 'un' || tokens[j + 1] === 'une' || tokens[j + 1] === 'onze')
      if (okEn || okFr) { j++; w = tokens[j] } else break
    }
    const k = kindOf(w)
    if (!k) break
    if (last === null) {
      if (k.kind === 'hundred') { hundreds = 100 } else { rest = k.value }
    } else if (k.kind === 'hundred') {
      // "one hundred", "deux cents"; only directly after a lone unit, or as first word
      if (last === 'unit' && hundreds === 0 && rest > 0 && rest < 10) { hundreds = rest * 100; rest = 0 } else break
    } else if (k.kind === 'ten') {
      // "quatre vingt(s)" = 80; otherwise a ten may only follow a hundred
      if (last === 'unit' && lastWord === 'quatre' && (w === 'vingt' || w === 'vingts') && rest === 4) rest = 80
      else if (last === 'hundred') rest = k.value
      else break
    } else if (k.kind === 'teen') {
      // "soixante dix-sept" (77), "quatre-vingt-seize" (96), "cent dix" (110)
      if (last === 'hundred') rest = k.value
      else if (last === 'ten' && (rest === 60 || rest === 80)) rest += k.value
      else break
    } else {
      // unit after a ten ("twenty eight", "vingt huit"), after "dix" in FR ("dix sept" = 17),
      // after a teen-ten combo ("soixante dix sept" = 77), or after a hundred ("cent trois")
      if (last === 'ten' && rest % 10 === 0 && rest >= 20) rest += k.value
      else if (last === 'teen' && rest % 10 === 0 && lastWord === 'dix' && k.value >= 7) rest += k.value
      else if (last === 'hundred') rest = k.value
      else break
    }
    last = k.kind
    lastWord = w
    j++
  }
  return { value: hundreds + rest, next: j }
}

/** Replace runs of number words with digits; splits hyphenated forms first. */
export function wordsToDigits(text: string): string {
  const tokens = text.replace(/-/g, ' ').split(/\s+/).filter(Boolean)
  const out: string[] = []
  let i = 0
  while (i < tokens.length) {
    // French "un/une" is usually an article ("un verset", "une parole"): keep it as a word
    // unless it is followed by a number, a range word, or nothing, or preceded by a reference word.
    if ((tokens[i] === 'un' || tokens[i] === 'une') && isArticle(tokens, i)) {
      out.push(tokens[i])
      i++
      continue
    }
    const r = parseNumberAt(tokens, i)
    if (r && r.next > i) {
      out.push(String(r.value))
      i = r.next
    } else {
      out.push(tokens[i])
      i++
    }
  }
  return out.join(' ')
}

const AFTER_NUMBER_OK = new Set(['a', 'au', 'et', 'jusqu', "jusqu'au", 'jusquau', ':', '.', ','])
const BEFORE_NUMBER_REF = new Set(['chapitre', 'chap', 'verset', 'versets', 'v', 'psaume', 'psaumes', 'a', 'au', 'et'])
function isArticle(tokens: string[], i: number): boolean {
  const prev = tokens[i - 1]
  const next = tokens[i + 1]
  if (prev !== undefined && BEFORE_NUMBER_REF.has(prev)) return false
  if (next === undefined) return false
  if (/^\d+$/.test(next) || isNumberWord(next) || AFTER_NUMBER_OK.has(next)) return false
  return true
}

const ORDINALS: Record<string, 1 | 2 | 3> = {
  '1': 1, '2': 2, '3': 3, i: 1, ii: 2, iii: 3,
  first: 1, second: 2, third: 3, '1st': 1, '2nd': 2, '3rd': 3,
  premier: 1, premiere: 1, '1er': 1, '1re': 1, '1ere': 1, deuxieme: 2, second_fr: 2, seconde: 2, '2e': 2, '2eme': 2,
  troisieme: 3, '3e': 3, '3eme': 3,
  one: 1, two: 2, three: 3, un: 1, une: 1, deux: 2, trois: 3
}

/** "first", "1", "premiere", "II" -> 1/2/3 when used before a numbered book. */
export function ordinalValue(w: string | undefined): 1 | 2 | 3 | undefined {
  if (!w) return undefined
  return ORDINALS[w]
}

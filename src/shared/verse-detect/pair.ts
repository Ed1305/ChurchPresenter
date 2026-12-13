import type { BibleInfo, Settings } from '../types'
import type { SpeechLang } from './detector'

/**
 * Which Bible(s) to show for a detected verse. With "both languages" on, French (Louis Segond)
 * is always on top and English (Berean Standard Bible) underneath, whichever language the verse
 * was heard in, so the preacher's French and the translator's English give the same slide.
 * With it off, the language that was spoken.
 */
export function pairFor(lang: SpeechLang, s: Pick<Settings, 'detect' | 'defaultBibleId' | 'dualLanguage'>): { bibleId: string | null; secondId: string | null } {
  const fr = s.detect.bibleFr ?? null
  const en = s.detect.bibleEn ?? null
  if (s.dualLanguage && fr && en && fr !== en) return { bibleId: fr, secondId: en }
  const bibleId = (lang === 'fr' ? fr ?? en : en ?? fr) ?? s.defaultBibleId
  return { bibleId, secondId: null }
}

/**
 * For a passage shown in two versions: when one is French and the other English and "both
 * languages" is on, French goes on top. Returns [top, underneath].
 */
export function frenchFirst(primary: Pick<BibleInfo, 'id' | 'language'>, second: Pick<BibleInfo, 'id' | 'language'> | null, dualLanguage: boolean): [string, string | null] {
  if (dualLanguage && second && primary.language === 'en' && second.language === 'fr') return [second.id, primary.id]
  return [primary.id, second?.id ?? null]
}

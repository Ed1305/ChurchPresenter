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

/**
 * Settings that make `bible` the Bible for its language everywhere: the English (or French)
 * line under a passage, the Library's version pickers and verse detection. Slots that hold a
 * Bible of another language are left alone.
 */
export function bibleForLanguagePatch(
  s: Pick<Settings, 'detect' | 'defaultBibleId' | 'secondBibleId'>,
  bibles: Pick<BibleInfo, 'id' | 'language'>[],
  bible: Pick<BibleInfo, 'id' | 'language'>
): Partial<Settings> {
  if (bible.language !== 'en' && bible.language !== 'fr') return {}
  const lang = (id: string | null) => bibles.find((b) => b.id === id)?.language
  const patch: Partial<Settings> = {
    detect: { ...s.detect, ...(bible.language === 'en' ? { bibleEn: bible.id } : { bibleFr: bible.id }) }
  }
  if (!s.defaultBibleId || lang(s.defaultBibleId) === bible.language) patch.defaultBibleId = bible.id
  else if (!s.secondBibleId || lang(s.secondBibleId) === bible.language) patch.secondBibleId = bible.id
  return patch
}

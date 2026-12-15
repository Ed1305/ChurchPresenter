// Bibles that are read from the publisher's online service one passage at a time, instead of
// being installed. The church pastes its own key in Settings; nothing of the text is bundled.
import type { BibleInfo } from './types'

/** ids of online Bibles start with this, so any part of the app can tell them apart */
export const ONLINE_PREFIX = 'online:'
export const ESV_ID = 'online:esv'

export const isOnlineBible = (id: string | null | undefined): boolean => !!id && id.startsWith(ONLINE_PREFIX)

/** Crossway asks for the ESV mark on every quotation and its notice with a link to esv.org. */
export const ESV_INFO: BibleInfo = {
  id: ESV_ID,
  name: 'English Standard Version (online)',
  abbreviation: 'ESV',
  language: 'en',
  copyright: 'ESV® Bible © 2001 by Crossway. Used by permission. All rights reserved. esv.org'
}

/** API.Bible: one entry per Bible the operator added from their own key's list */
export const API_BIBLE_PREFIX = 'online:apibible:'
export interface ApiBibleChoice { bibleId: string; name: string; abbreviation: string; language: 'en' | 'fr' | 'other' }
export const apiBibleAppId = (bibleId: string): string => `${API_BIBLE_PREFIX}${bibleId}`
export const apiBibleIdOf = (appId: string): string | null => (appId.startsWith(API_BIBLE_PREFIX) ? appId.slice(API_BIBLE_PREFIX.length) : null)

export function apiBibleInfo(c: ApiBibleChoice): BibleInfo {
  return { id: apiBibleAppId(c.bibleId), name: `${c.name} (online)`, abbreviation: c.abbreviation, language: c.language, copyright: '' }
}

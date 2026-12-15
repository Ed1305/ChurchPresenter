import type { ScriptureRef } from './verse-detect/parse'
import type { Detection } from './verse-detect/detector'

export type VerseType = 'V' | 'C' | 'B' | 'P' | 'I' | 'E' | 'O'
export const VERSE_TYPE_LABEL: Record<VerseType, string> = {
  V: 'Verse', C: 'Chorus', B: 'Bridge', P: 'Pre-chorus', I: 'Intro', E: 'Ending', O: 'Other'
}

export interface SongVerse { type: VerseType; number: number; text: string }

export interface Song {
  id: string
  title: string
  alternateTitle: string
  verses: SongVerse[]
  verseOrder: string
  authors: string[]
  copyright: string
  ccliNumber: string
  comments: string
  themeId: string | null
  topics: string[]
  songbook: string
  songbookEntry: string
  /** backing track that plays when the song goes live */
  audioPath: string | null
  createdAt: string
  updatedAt: string
}
export type SongInput = Omit<Song, 'id' | 'createdAt' | 'updatedAt' | 'topics' | 'songbook' | 'songbookEntry' | 'audioPath'> &
  { id?: string; topics?: string[]; songbook?: string; songbookEntry?: string; audioPath?: string | null }
export type SongSearchField = 'all' | 'title' | 'lyrics' | 'author' | 'topic' | 'songbook' | 'copyright' | 'ccli' | 'theme'
export interface SongSummary { id: string; title: string; alternateTitle: string; authors: string; firstLine: string }

export interface BibleInfo { id: string; name: string; abbreviation: string; language: 'en' | 'fr' | 'other'; copyright: string }
export interface VerseText { book: number; chapter: number; verse: number; text: string }
export interface VerseRange {
  bible: BibleInfo
  ref: ScriptureRef
  label: string
  verses: VerseText[]
  second?: { bible: BibleInfo; verses: VerseText[] }
  /** set when an online Bible could not be read and an installed one is shown instead */
  notice?: string
}
export type BibleLayout = 'verse-per-slide' | 'verse-per-line' | 'continuous' | 'continuous-whole'

export interface CustomSlideSet { id: string; title: string; slides: string[]; credits: string; themeId: string | null }

// ---------- themes ----------
export interface FontSpec {
  family: string
  color: string
  size: number // px at 1080p; scaled to the output height
  lineSpacing: number // extra px between lines at 1080p
  bold: boolean
  /** exact weight (e.g. 600 semibold); overrides bold when set */
  weight?: number
  italic: boolean
  outline: { on: boolean; color: string; size: number }
  shadow: { on: boolean; color: string; size: number }
}
export interface Area { auto: boolean; x: number; y: number; w: number; h: number } // percentages of the screen
export interface ThemeData {
  background:
    | { type: 'solid'; color: string }
    | { type: 'gradient'; from: string; to: string; direction: 'vertical' | 'horizontal' | 'diagonal' | 'radial' }
    | { type: 'image'; path: string; fill: string }
    | { type: 'video'; path: string; fill: string }
  main: FontSpec
  footer: Omit<FontSpec, 'lineSpacing' | 'outline' | 'shadow'>
  alignH: 'left' | 'center' | 'right' | 'justify'
  alignV: 'top' | 'middle' | 'bottom'
  transitions: boolean
  mainArea: Area
  footerArea: Area
}
export interface Theme { id: string; name: string; data: ThemeData; isBuiltin: boolean }

// ---------- slides & service ----------
export interface Slide {
  label: string // "V1", "C1", "John 3:16", "1"
  text: string // may contain {tag}...{/tag} formatting
  image?: string // absolute path for image slides
  media?: { path: string; kind: 'audio' | 'video' } // audio/video item
}
export type ItemKind = 'song' | 'bible' | 'custom' | 'image' | 'media'
export interface ServiceItemPayload {
  slides: Slide[]
  footer: string[] // lines shown in the footer
  mediaPath?: string
  bibleRef?: ScriptureRef
  bibleId?: string
  secondBibleId?: string | null
  /** text from an online Bible (ESV): not kept in the history, read again when shown again */
  online?: boolean
  /** song backing track, played with the transport like a media item */
  backgroundAudio?: string
  /** audio/video: start playing from here (seconds) */
  startAt?: number
  /** theme chosen on the song / slide set itself (used at "song" theme level) */
  contentThemeId?: string | null
}
export interface ServiceItem {
  id: string
  kind: ItemKind
  refId: string | null
  title: string
  notes: string
  themeId: string | null
  payload: ServiceItemPayload
}
/** A Bible passage that went live, kept so it can be shown again. */
export interface ShownHistoryRow { id: string; title: string; shownAt: string; item: ServiceItem }
export interface Service { id: string; name: string; serviceDate: string | null; themeId: string | null; items: ServiceItem[]; dirty?: boolean }
export interface ServiceSummary { id: string; name: string; serviceDate: string | null; updatedAt: string; itemCount: number }

// ---------- live ----------
export type BlankMode = 'none' | 'black' | 'theme' | 'hidden'
export interface ControllerState { item: ServiceItem | null; slide: number; theme: ThemeData | null }
export interface LiveState {
  preview: ControllerState
  live: ControllerState
  blank: BlankMode
  loop: { on: boolean; seconds: number }
  alert: { text: string; until: number } | null
  /** transport for a live audio/video item; position in seconds at time `at` (ms epoch) */
  media: { playing: boolean; position: number; at: number; duration: number }
  /** a picture shown instead of the theme background until cleared ("replace live background") */
  backgroundOverride: string | null
  displayOpen: boolean
  serviceItemId: string | null // which service row is live (for highlighting)
  rev: number
}

export interface DisplayInfo { id: number; label: string; width: number; height: number; primary: boolean; x: number; y: number }

// ---------- settings ----------
/** suggest: card only; auto-preview: card + load into Preview. Nothing goes live without the operator. */
export type PictureFit = 'whole' | 'fill'
export type DetectMode = 'suggest' | 'auto-preview'
export type DetectEngine = 'local' | 'cloud'
export interface Settings {
  globalThemeId: string | null
  themeLevel: 'song' | 'service' | 'global'
  displayId: number | null
  unblankOnGoLive: boolean
  wrap: 'stop' | 'wrap' | 'next-item'
  bibleLayout: BibleLayout
  showVerseNumbers: boolean
  defaultBibleId: string | null
  secondBibleId: string | null
  /** show scripture in both languages: French on top, English underneath */
  dualLanguage: boolean
  /** theme every Bible passage uses (at the default "song's own theme" level); null = the usual theme */
  scriptureThemeId: string | null
  /** pictures on the projector: 'whole' shows all of it (soft blurred edges fill the rest), 'fill' covers the screen (edges may be cut) */
  pictureFit: PictureFit
  themeDefaultsVersion: number
  /** bundled Bibles already installed once (so a Bible you remove is not put back) */
  bundledInstalled: string[]
  bibleDefaultsVersion: number
  /** an ESV API key is saved (encrypted, outside the settings table) */
  esvKeySet: boolean
  /** API.Bible: a key is saved (encrypted, outside the settings table) and the Bibles added from it */
  apiBible: { keySet: boolean; chosen: { bibleId: string; name: string; abbreviation: string; language: 'en' | 'fr' | 'other' }[] }
  ccliLicence: string
  alert: { color: string; background: string; size: number; seconds: number; position: 'top' | 'bottom'; scroll: boolean }
  mediaAutoplay: boolean
  firstRunDone: boolean
  customTags: { tag: string; description: string; open: string; close: string }[]
  lan: { enabled: boolean; port: number; pin: string }
  obs: {
    themeId: string | null
    transparent: boolean
    /** Go Live switches OBS to `scene` through obs-websocket (OBS 28+: Tools > WebSocket Server Settings) */
    switchOnLive: boolean
    /** OBS's address, usually this PC */
    host: string
    port: number
    /** the scene that shows the scripture, exactly as named in OBS */
    scene: string
    /** 'bible': only Bible passages switch OBS; 'all': anything that goes live */
    switchFor: 'bible' | 'all'
    /** an obs-websocket password is saved (encrypted, outside the settings table) */
    passwordSet: boolean
  }
  detect: {
    engine: DetectEngine
    model: 'base' | 'small'
    language: 'auto' | 'en' | 'fr'
    mode: DetectMode
    threshold: number
    bibleEn: string | null
    bibleFr: string | null
    micDeviceId: string | null
    /** software gain on the microphone, 1 = as is */
    micBoost: number
    /** browser noise suppression: helps with a fan, but can swallow a distant speaker */
    cleanNoise: boolean
    deepgramKeySet: boolean
  }
}

export type { ScriptureRef, Detection }

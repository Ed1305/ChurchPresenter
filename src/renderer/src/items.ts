// Turn library content into service items (snapshots that keep playing even if the source changes).
import { bibleFooter, bibleToSlides, customToSlides, displayTitle, songFooter, songToSlides } from '@shared/slides'
import { isOnlineBible } from '@shared/online-bibles'
import type { CustomSlideSet, ServiceItem, Settings, Song, VerseRange } from '@shared/types'

export function songItem(song: Song, settings: Settings): ServiceItem {
  return {
    id: crypto.randomUUID(), kind: 'song', refId: song.id, title: displayTitle(song.title), notes: '', themeId: null,
    payload: { slides: songToSlides(song), footer: songFooter(song, settings.ccliLicence), contentThemeId: song.themeId, ...(song.audioPath ? { backgroundAudio: song.audioPath } : {}) }
  }
}

export function bibleItem(range: VerseRange, settings: Settings): ServiceItem {
  return {
    id: crypto.randomUUID(), kind: 'bible', refId: null,
    title: range.second ? `${range.label} (${range.bible.abbreviation} / ${range.second.bible.abbreviation})` : `${range.label} (${range.bible.abbreviation})`,
    notes: '', themeId: null,
    payload: { slides: bibleToSlides(range, settings.bibleLayout, settings.showVerseNumbers), footer: bibleFooter(range), bibleRef: range.ref, bibleId: range.bible.id, secondBibleId: range.second?.bible.id ?? null, ...(isOnlineBible(range.bible.id) || isOnlineBible(range.second?.bible.id) ? { online: true } : {}), contentThemeId: settings.scriptureThemeId ?? null }
  }
}

export function customItem(c: CustomSlideSet): ServiceItem {
  return {
    id: crypto.randomUUID(), kind: 'custom', refId: c.id, title: displayTitle(c.title), notes: '', themeId: null,
    payload: { slides: customToSlides(c), footer: c.credits ? [c.credits] : [], contentThemeId: c.themeId }
  }
}

export interface PictureRow { id: string; name: string; path: string; group: string }
export function picturesItem(rows: PictureRow[], title: string): ServiceItem {
  return {
    id: crypto.randomUUID(), kind: 'image', refId: null, title, notes: '', themeId: null,
    payload: { slides: rows.map((r) => ({ label: r.name, text: '', image: r.path })), footer: [] }
  }
}

export interface MediaRow { id: string; kind: 'audio' | 'video'; name: string; path: string; group: string }
export function mediaItem(r: MediaRow): ServiceItem {
  return {
    id: crypto.randomUUID(), kind: 'media', refId: r.id, title: r.name, notes: '', themeId: null,
    payload: { slides: [{ label: r.kind === 'audio' ? 'Audio' : 'Video', text: '', media: { path: r.path, kind: r.kind } }], footer: [], mediaPath: r.path }
  }
}

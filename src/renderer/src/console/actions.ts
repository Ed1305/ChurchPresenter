import type { CustomSlideSet, ServiceItem, Song, VerseRange } from '@shared/types'
import { call } from '../api'
import { bibleItem, customItem, songItem } from '../items'
import { attempt, useStore } from '../store'

export type Target = 'preview' | 'live' | 'add'

export async function sendItem(item: ServiceItem, target: Target): Promise<void> {
  if (target === 'add') { useStore.getState().addItem(item, true); return }
  await call(target === 'live' ? 'live.goLive' : 'live.preview', item, 0)
}

export const sendSong = (id: string, target: Target) => attempt(async () => {
  const settings = useStore.getState().settings!
  const song = await call<Song>('songs.get', id)
  await sendItem(songItem(song, settings), target)
})

export const sendBible = (range: VerseRange, target: Target) => attempt(async () => {
  await sendItem(bibleItem(range, useStore.getState().settings!), target)
})

export const sendCustom = (id: string, target: Target) => attempt(async () => {
  const c = await call<CustomSlideSet>('custom.get', id)
  await sendItem(customItem(c), target)
})

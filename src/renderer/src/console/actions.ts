import type { DragEvent } from 'react'
import type { CustomSlideSet, ScriptureRef, ServiceItem, Song, VerseRange } from '@shared/types'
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

// ---------- drag from the library into the service ----------
export const DRAG_TYPE = 'application/x-churchpresenter'
export type DragPayload =
  | { kind: 'song'; id: string }
  | { kind: 'custom'; id: string }
  | { kind: 'bible'; bibleId: string; ref: ScriptureRef; secondId: string | null }

export function dragProps(payload: DragPayload) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => { e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(payload)); e.dataTransfer.effectAllowed = 'copy' }
  }
}

export async function itemFromDrag(p: DragPayload): Promise<ServiceItem> {
  const settings = useStore.getState().settings!
  if (p.kind === 'song') return songItem(await call<Song>('songs.get', p.id), settings)
  if (p.kind === 'custom') return customItem(await call<CustomSlideSet>('custom.get', p.id))
  return bibleItem(await call<VerseRange>('bibles.lookup', p.bibleId, p.ref, p.secondId), settings)
}

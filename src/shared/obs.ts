// OBS scene switching on Go Live. Pure helpers here (shared, unit-tested); the websocket
// client that talks to OBS lives in src/main/obs.ts.
import type { ItemKind, Settings } from './types'

export type ObsSettings = Settings['obs']
export type ObsSwitchFor = 'bible' | 'all'

/**
 * The OBS scene to switch to when an item goes live, or null to leave OBS alone.
 * "Bible verses only" (the default) leaves songs, pictures and the rest to the operator.
 */
export function obsSceneForLive(kind: ItemKind, obs: Pick<ObsSettings, 'switchOnLive' | 'scene' | 'switchFor'>): string | null {
  if (!obs.switchOnLive) return null
  const scene = (obs.scene ?? '').trim()
  if (!scene) return null
  if ((obs.switchFor ?? 'bible') === 'bible' && kind !== 'bible') return null
  return scene
}

/** ws://host:port for obs-websocket; accepts "192.168.1.5", "localhost:4455" or a full ws:// address. */
export function obsAddress(host: string, port: number): string {
  const h = (host ?? '').trim() || '127.0.0.1'
  if (/^wss?:\/\//i.test(h)) return h
  if (/:\d+$/.test(h) && !h.includes(']')) return `ws://${h}`
  return `ws://${h}:${port > 0 && port < 65536 ? port : 4455}`
}

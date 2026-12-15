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

/** obs-websocket's own default port (OBS 28+) */
export const OBS_DEFAULT_PORT = 4455
/** ChurchPresenter's own server (phone remote, OBS browser source, stage view) */
export const APP_DEFAULT_PORT = 4316

/** The port the OBS link really uses, also when the address already names one ("pc:4456"). */
export function obsPortOf(host: string, port: number): number {
  try { return Number(new URL(obsAddress(host, port)).port) || OBS_DEFAULT_PORT } catch { return port || OBS_DEFAULT_PORT }
}

/**
 * Whether ChurchPresenter's own server may use `lanPort`. It must not take OBS's port: OBS's
 * default (4455) is kept free, and so is the port set for the OBS link. Otherwise the app ends up
 * talking to itself instead of OBS ("socket hang up").
 */
export function lanPortClash(lanPort: number, obs: Pick<ObsSettings, 'host' | 'port'>): boolean {
  return lanPort === OBS_DEFAULT_PORT || lanPort === obsPortOf(obs.host, obs.port)
}

/** A free port for ChurchPresenter's own server when the saved one clashes with OBS. */
export function safeLanPort(lanPort: number, obs: Pick<ObsSettings, 'host' | 'port'>): number {
  if (!lanPortClash(lanPort, obs)) return lanPort
  for (let p = APP_DEFAULT_PORT; p < APP_DEFAULT_PORT + 20; p++) if (!lanPortClash(p, obs)) return p
  return APP_DEFAULT_PORT
}

import { useEffect, useState } from 'react'
import type { LiveState, Settings } from '@shared/types'
import { call, on } from './api'
import { setCustomTags } from '@shared/tags'

/** Subscribe to the live state pushed by the main process (used by display & stage windows). */
export function useLiveState(): LiveState | null {
  const [state, setState] = useState<LiveState | null>(null)
  useEffect(() => {
    let alive = true
    call<LiveState>('live.state').then((s) => alive && setState(s)).catch(() => {})
    const off = on('live:state', (s: LiveState) => setState((cur) => (!cur || s.rev >= cur.rev ? s : cur)))
    return () => { alive = false; off() }
  }, [])
  return state
}

export function useSettings(): Settings | null {
  const [s, setS] = useState<Settings | null>(null)
  useEffect(() => {
    const apply = (x: Settings) => { setCustomTags(x.customTags); setS(x) }
    call<Settings>('settings.get').then(apply).catch(() => {})
    return on('settings:changed', apply)
  }, [])
  return s
}

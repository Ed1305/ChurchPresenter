import { useEffect, useState } from 'react'
import type { Theme } from '@shared/types'
import { call } from '../api'
import { withBackground } from '@shared/theme'
import { SlideRender } from '../components/SlideRender'
import { useLiveState, useSettings } from '../useLive'

/**
 * S02 projector output, and (obs) the overlay for OBS Browser Source: same live state,
 * optionally a different theme (e.g. lower third) and a transparent background.
 */
function toggleFullscreen(): void {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  else document.documentElement.requestFullscreen().catch(() => {})
}

export function Display({ obs = false }: { obs?: boolean }) {
  const live = useLiveState()
  const settings = useSettings()
  const [themes, setThemes] = useState<Theme[]>([])

  useEffect(() => {
    document.title = obs ? 'ChurchPresenter for OBS' : 'ChurchPresenter output'
    if (obs) { document.documentElement.style.background = 'transparent'; document.body.style.background = 'transparent' }
    const esc = (e: KeyboardEvent) => {
      if (obs) return
      if (e.key === 'Escape' && !document.fullscreenElement) window.close()
      if (e.key === 'F11') { e.preventDefault(); toggleFullscreen() }
    }
    // the output window opens as a small window when Windows shows only one screen (duplicate mode):
    // F11 or a double-click makes it fill the screen
    const dbl = () => { if (!obs) toggleFullscreen() }
    window.addEventListener('keydown', esc)
    window.addEventListener('dblclick', dbl)
    return () => { window.removeEventListener('keydown', esc); window.removeEventListener('dblclick', dbl) }
  }, [obs])
  useEffect(() => {
    if (obs) call<Theme[]>('themes.list').then(setThemes).catch(() => {})
  }, [obs, settings?.obs.themeId])

  const c = live?.live
  const slide = c?.item?.payload.slides[c.slide] ?? null
  const alert = live?.alert && settings ? { text: live.alert.text, ...settings.alert } : null
  // keep "alert.scroll" etc. from settings
  const obsTheme = obs && settings?.obs.themeId ? themes.find((t) => t.id === settings.obs.themeId)?.data : null
  const transparent = obs && (settings?.obs.transparent ?? true)
  return (
    <SlideRender fullscreen slide={slide} footer={c?.item?.payload.footer} theme={obsTheme ?? withBackground(c?.theme ?? null, live?.backgroundOverride ?? null)}
      blank={live?.blank ?? 'none'} alert={alert} transparent={transparent} pictureFit={settings?.pictureFit}
      media={live?.media} muted={obs} backgroundAudio={c?.item?.payload.backgroundAudio} onMediaReport={obs ? undefined : (d, ended) => { call('live.mediaReport', d, ended).catch(() => {}) }} />
  )
}

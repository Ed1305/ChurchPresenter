import { useEffect } from 'react'
import { SlideRender } from '../components/SlideRender'
import { useLiveState, useSettings } from '../useLive'

/** S02 projector output: the live controller's state, full screen, nothing else. */
export function Display() {
  const live = useLiveState()
  const settings = useSettings()
  useEffect(() => {
    document.title = 'ChurchPresenter output'
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') window.close() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  const c = live?.live
  const slide = c?.item?.payload.slides[c.slide] ?? null
  const alert = live?.alert && settings ? { text: live.alert.text, ...settings.alert } : null
  return (
    <SlideRender fullscreen slide={slide} footer={c?.item?.payload.footer} theme={c?.theme ?? null} blank={live?.blank ?? 'none'} alert={alert} />
  )
}

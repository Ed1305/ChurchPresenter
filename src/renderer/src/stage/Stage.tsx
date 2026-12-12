import { useEffect, useState } from 'react'
import { stripTags } from '@shared/tags'
import { useLiveState } from '../useLive'

/** S14 stage view: big plain text for singers and musicians, with the clock and what's next. */
export function Stage() {
  const live = useLiveState()
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    document.title = 'Stage view'
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  const c = live?.live
  const slides = c?.item?.payload.slides ?? []
  const cur = slides[c?.slide ?? 0]
  const next = slides[(c?.slide ?? 0) + 1]
  return (
    <div className="stage">
      <div className="stage-top">
        <div className="col" style={{ gap: 'var(--space-2)' }}>
          <div className="muted truncate">{c?.item?.title ?? 'Nothing live'}</div>
          {c?.item?.notes && <div className="muted truncate">{c.item.notes}</div>}
          <div className="row" style={{ gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            {slides.map((s, i) => <span key={i} className={`chip${i === c?.slide ? ' live' : ''}`}>{s.label}</span>)}
          </div>
        </div>
        <div className="stage-clock" aria-label="Time">{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
      </div>
      <div className="stage-current">{live?.blank !== 'none' && live?.blank ? '(screen blanked)\n' : ''}{cur ? (cur.image ? `Picture: ${cur.label}` : stripTags(cur.text)) : ''}</div>
      <div className="stage-next">{next ? (next.image ? `Next picture: ${next.label}` : stripTags(next.text)) : <span className="muted">End of item</span>}</div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { chordLines, chordRow } from '@shared/chords'
import { stripTags } from '@shared/tags'
import { useLiveState } from '../useLive'

/** S15 chord view: the live slide with chords above the words, transposable, for the band. */
export function Chords() {
  const live = useLiveState()
  const [steps, setSteps] = useState(() => Number(localStorage.getItem('cp-transpose') ?? 0) || 0)
  useEffect(() => { document.title = 'Chord view'; localStorage.setItem('cp-transpose', String(steps)) }, [steps])
  const c = live?.live
  const slides = c?.item?.payload.slides ?? []
  const cur = slides[c?.slide ?? 0]
  const next = slides[(c?.slide ?? 0) + 1]
  const render = (text: string) => chordLines(text.replace(/\{\/?[a-z0-9]+\}/gi, ''), steps).map((l, i) => (
    <div key={i} className="chord-pair">{l.chords.length > 0 && <div className="chord-row">{chordRow(l)}</div>}<div>{l.words || ' '}</div></div>
  ))
  return (
    <div className="stage chords">
      <div className="stage-top">
        <div className="muted truncate">{c?.item?.title ?? 'Nothing live'} {cur ? `· ${cur.label}` : ''}</div>
        <div className="row">
          <button className="btn icon" aria-label="Transpose down" onClick={() => setSteps(steps - 1)}><Minus /></button>
          <span className="mono" aria-live="polite">{steps > 0 ? `+${steps}` : steps}</span>
          <button className="btn icon" aria-label="Transpose up" onClick={() => setSteps(steps + 1)}><Plus /></button>
        </div>
      </div>
      <div className="chord-current">{cur && !cur.image ? render(cur.text) : ''}</div>
      <div className="stage-next">{next && !next.image ? stripTags(next.text) : ''}</div>
    </div>
  )
}

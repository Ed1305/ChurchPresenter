import { useEffect, useRef } from 'react'
import { ChevronDown, ChevronUp, EyeOff, Image as ImageIcon, Play, Repeat, Square, SquareX } from 'lucide-react'
import { stripTags } from '@shared/tags'
import { call, mediaUrl } from '../api'
import { attempt, useStore } from '../store'
import { SlideRender } from '../components/SlideRender'

/** S01f preview controller / S01g live controller. */
export function Controller({ which }: { which: 'preview' | 'live' }) {
  const live = useStore((s) => s.live)
  const settings = useStore((s) => s.settings)
  const c = live?.[which]
  const item = c?.item ?? null
  const slides = item?.payload.slides ?? []
  const isLive = which === 'live'
  const listRef = useRef<HTMLOListElement>(null)

  // keep the current slide in view
  useEffect(() => {
    listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [c?.slide, item?.id])

  const setSlide = (i: number) => attempt(() => call('live.setSlide', which, i))
  const blank = live?.blank ?? 'none'
  const alert = isLive && live?.alert && settings ? { text: live.alert.text, ...settings.alert } : null

  return (
    <section className="pane" aria-label={isLive ? 'Live' : 'Preview'}>
      <div className="pane-head">
        <span className={`pane-title ${which}`}>{isLive ? 'Live' : 'Preview'}</span>
        <span className="truncate grow" title={item?.title}>{item?.title ?? ''}</span>
        {isLive && live?.displayOpen === false && item && <span className="badge" title="The output window is closed">Output closed</span>}
      </div>
      <div className="ctl-screen">
        <SlideRender outline slide={slides[c?.slide ?? 0] ?? null} footer={item?.payload.footer} theme={c?.theme ?? null}
          blank={isLive ? blank : 'none'} alert={alert} label={isLive ? 'Live output' : 'Preview'} />
      </div>
      <div className="toolbar" role="toolbar" aria-label={`${isLive ? 'Live' : 'Preview'} controls`}>
        <button className="btn icon" aria-label="Previous slide" title="Previous slide (Up)" disabled={!item} onClick={() => attempt(() => call('live.prev', which))}><ChevronUp /></button>
        <button className="btn icon" aria-label="Next slide" title="Next slide (Down)" disabled={!item} onClick={() => attempt(() => call('live.next', which))}><ChevronDown /></button>
        {!isLive && <button className="btn live" disabled={!item} onClick={() => attempt(() => call('live.previewToLive'))}><Play /> Go live</button>}
        {isLive && (
          <>
            <span className="grow" />
            <button className={`btn icon${blank === 'black' ? ' on-live' : ''}`} aria-pressed={blank === 'black'} aria-label="Blank to black" title="Blank to black (B)" onClick={() => attempt(() => call('live.blank', 'black'))}><Square /></button>
            <button className={`btn icon${blank === 'theme' ? ' on-live' : ''}`} aria-pressed={blank === 'theme'} aria-label="Show background only" title="Background only (T)" onClick={() => attempt(() => call('live.blank', 'theme'))}><ImageIcon /></button>
            <button className={`btn icon${blank === 'hidden' ? ' on-live' : ''}`} aria-pressed={blank === 'hidden'} aria-label="Hide output" title="Hide output" onClick={() => attempt(() => call('live.blank', 'hidden'))}><EyeOff /></button>
            <button className={`btn icon${live?.loop.on ? ' on' : ''}`} aria-pressed={!!live?.loop.on} aria-label="Loop slides" title="Loop slides" disabled={!item} onClick={() => attempt(() => call('live.loop', !live?.loop.on))}><Repeat /></button>
            <input className="input num-input" type="number" min={1} max={600} aria-label="Seconds per slide" title="Seconds per slide"
              value={live?.loop.seconds ?? 5} onChange={(e) => attempt(() => call('live.loop', !!live?.loop.on, Number(e.target.value)))} />
            <button className="btn icon" aria-label="Clear live" title="Clear live" disabled={!item} onClick={() => attempt(() => call('live.clear'))}><SquareX /></button>
          </>
        )}
      </div>
      <div className="pane-body">
        {!item && <div className="empty"><span>{isLive ? 'Nothing is live. Double-click an item, or press Go live.' : 'Click something in the library or service to preview it here.'}</span></div>}
        <ol ref={listRef} className="slide-list" aria-label="Slides">
          {slides.map((s, i) => (
            <li key={i} className={`slide-row ${which}`} aria-current={i === c?.slide} tabIndex={0}
              onClick={() => setSlide(i)}
              onDoubleClick={() => !isLive && item && attempt(() => call('live.goLive', item, i))}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); isLive ? setSlide(i) : item && attempt(() => call('live.goLive', item, i)) } }}>
              <span className="chip">{s.label.length > 8 ? s.label.split(' ').pop() : s.label}</span>
              {s.image ? <img className="slide-thumb" src={mediaUrl(s.image)} alt={s.label} /> : <span className="slide-text">{stripTags(s.text)}</span>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

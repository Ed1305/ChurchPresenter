import { useEffect, useRef } from 'react'
import { ChevronDown, ChevronUp, EyeOff, Image as ImageIcon, Pause, Play, Repeat, Square, SquareX } from 'lucide-react'
import { useNow } from '../useNow'
import { withBackground } from '@shared/theme'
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
        <SlideRender outline slide={slides[c?.slide ?? 0] ?? null} footer={item?.payload.footer} theme={isLive ? withBackground(c?.theme ?? null, live?.backgroundOverride ?? null) : c?.theme ?? null}
          blank={isLive ? blank : 'none'} alert={alert} label={isLive ? 'Live output' : 'Preview'} pictureFit={settings?.pictureFit}
          media={isLive ? live?.media : undefined}
          backgroundAudio={isLive ? item?.payload.backgroundAudio : undefined}
          // sound comes from the output screen; with the output closed the console plays it instead
          muted={!isLive || !!live?.displayOpen}
          onMediaReport={isLive ? (d, ended) => { if (!ended || !live?.displayOpen) call('live.mediaReport', d, ended).catch(() => {}) } : undefined} />
      </div>
      {isLive && (item?.kind === 'media' || item?.payload.backgroundAudio) && live && <MediaBar media={live.media} />}
      <div className="toolbar" role="toolbar" aria-label={`${isLive ? 'Live' : 'Preview'} controls`}>
        <button className="btn icon" aria-label="Previous slide" title="Previous slide (Up)" disabled={!item} onClick={() => attempt(() => call('live.prev', which))}><ChevronUp /></button>
        <button className="btn icon" aria-label="Next slide" title="Next slide (Down)" disabled={!item} onClick={() => attempt(() => call('live.next', which))}><ChevronDown /></button>
        {!isLive && <button className="btn live" disabled={!item} onClick={() => attempt(() => call('live.previewToLive'))}><Play /> Go live</button>}
        {isLive && (
          <>
            {item?.kind === 'song' && (
              <select className="select" aria-label="Go to verse" title="Jump to a verse" value=""
                onChange={(e) => { const i = slides.findIndex((x) => x.label === e.target.value); if (i >= 0) setSlide(i) }}>
                <option value="">Go to…</option>
                {[...new Set(slides.map((x) => x.label))].map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            )}
            <span className="grow" />
            <button className={`btn icon${blank === 'black' ? ' on-live' : ''}`} aria-pressed={blank === 'black'} aria-label="Blank to black" title="Blank to black (B)" onClick={() => attempt(() => call('live.blank', 'black'))}><Square /></button>
            <button className={`btn icon${blank === 'theme' ? ' on-live' : ''}`} aria-pressed={blank === 'theme'} aria-label="Show background only" title="Background only (T)" onClick={() => attempt(() => call('live.blank', 'theme'))}><ImageIcon /></button>
            <button className={`btn icon${blank === 'hidden' ? ' on-live' : ''}`} aria-pressed={blank === 'hidden'} aria-label="Hide output" title="Hide output" onClick={() => attempt(() => call('live.blank', 'hidden'))}><EyeOff /></button>
            <button className={`btn icon${live?.loop.on ? ' on' : ''}`} aria-pressed={!!live?.loop.on} aria-label="Loop slides" title="Loop slides" disabled={!item} onClick={() => attempt(() => call('live.loop', !live?.loop.on))}><Repeat /></button>
            <input className="input num-input" type="number" min={1} max={600} aria-label="Seconds per slide" title="Seconds per slide"
              value={live?.loop.seconds ?? 5} onChange={(e) => attempt(() => call('live.loop', !!live?.loop.on, Number(e.target.value)))} />
            {live?.backgroundOverride && <button className="btn" title="Go back to the theme background" onClick={() => attempt(() => call('live.setBackground', null))}>Theme background</button>}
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

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function MediaBar({ media }: { media: NonNullable<import('@shared/types').LiveState['media']> }) {
  const now = useNow(media.playing ? 500 : 0)
  const pos = Math.min(media.playing ? media.position + (now - media.at) / 1000 : media.position, media.duration || Infinity)
  return (
    <div className="toolbar" role="group" aria-label="Media">
      {media.playing
        ? <button className="btn icon" aria-label="Pause" title="Pause" onClick={() => attempt(() => call('live.mediaPause'))}><Pause /></button>
        : <button className="btn icon live" aria-label="Play" title="Play" onClick={() => attempt(() => call('live.mediaPlay'))}><Play /></button>}
      <span className="mono muted">{fmt(pos)}</span>
      <input className="grow" type="range" min={0} max={media.duration || 1} step={0.5} value={pos} aria-label="Position"
        onChange={(e) => attempt(() => call('live.mediaSeek', Number(e.target.value)))} />
      <span className="mono muted">{media.duration ? fmt(media.duration) : '--:--'}</span>
    </div>
  )
}

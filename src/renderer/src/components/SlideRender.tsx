// One renderer for the projector, the preview/live monitors and the stage thumbnails.
// It always lays out a 1920x1080 canvas and scales it, so what the operator sees in the
// console is exactly what the congregation sees.
import { CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { backgroundCss, DEFAULT_THEME } from '@shared/theme'
import { renderTags } from '@shared/tags'
import type { BlankMode, LiveState, PictureFit, Slide, ThemeData } from '@shared/types'
import { mediaUrl } from '../api'

import { BASE_H, BASE_W, canvasWidthFor } from '@shared/screen'
export { BASE_H, BASE_W }
const MIN_FONT = 28

interface Props {
  slide: Slide | null
  footer?: string[]
  theme: ThemeData | null
  blank?: BlankMode
  alert?: { text: string; color: string; background: string; size: number; position: 'top' | 'bottom'; scroll?: boolean } | null
  /** fill the window (projector) instead of a 16:9 frame */
  fullscreen?: boolean
  outline?: boolean
  label?: string
  /** OBS overlay: no background at all, so the camera shows through */
  transparent?: boolean
  /** live transport for audio/video items; without it media shows paused at the start */
  media?: LiveState['media']
  muted?: boolean
  /** a song's backing track (plays, invisible, with the same transport) */
  backgroundAudio?: string
  /** called with the file length when known, and when playback reaches the end */
  onMediaReport?(duration: number, ended: boolean): void
  /** how a picture slide meets the screen's shape */
  pictureFit?: PictureFit
}

export function SlideRender({ slide, footer = [], theme, blank = 'none', alert, fullscreen, outline, label, transparent, media, muted = true, onMediaReport, backgroundAudio, pictureFit = 'whole' }: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const t = theme ?? DEFAULT_THEME

  useLayoutEffect(() => {
    const el = frame.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // projector: the canvas takes the screen's own shape (4:3 at 800x600, 16:9 at 1920x1080), so it
  // fills the whole screen with no black bars; frame (console monitors): 16:9, width-driven
  const canvasW = fullscreen ? canvasWidthFor(box.w, box.h) : BASE_W
  const scale = fullscreen ? box.h / BASE_H || 0 : box.w / BASE_W || 0
  const offX = 0
  const offY = 0
  const showBg = !transparent && blank !== 'black' && blank !== 'hidden'
  const showText = blank === 'none'

  return (
    <div ref={frame} className={fullscreen ? 'display-root' : `screen-frame${outline ? ' outline' : ''}`} aria-label={label} role={label ? 'img' : undefined}
      style={transparent ? { background: 'transparent' } : undefined}>
      <div className="stage-canvas" style={{ width: canvasW, height: BASE_H, transform: `translate(${offX}px, ${offY}px) scale(${scale})` }}>
        {!transparent && <div className="layer" style={{ background: showBg ? backgroundCss(t, mediaUrl) : '#000', opacity: showBg ? 1 : 0 }} />}
        {showBg && t.background.type === 'video' && (
          <video className="layer" src={mediaUrl(t.background.path)} autoPlay loop muted playsInline style={{ objectFit: 'cover', width: '100%', height: '100%' }} />
        )}
        {showText && slide?.image && (
          <>
            {/* a picture never shows the theme behind it: black, then (whole) a soft blurred copy fills the screen's edges */}
            {!transparent && <div className="layer" style={{ background: '#000' }} />}
            {!transparent && pictureFit === 'whole' && (
              <img className="layer" src={mediaUrl(slide.image)} alt="" aria-hidden style={{ objectFit: 'cover', width: '100%', height: '100%', filter: 'blur(40px) brightness(0.45)', transform: 'scale(1.1)' }} />
            )}
            <img className="layer" src={mediaUrl(slide.image)} alt="" style={{ objectFit: pictureFit === 'fill' ? 'cover' : 'contain', width: '100%', height: '100%' }} />
          </>
        )}
        {backgroundAudio && !slide?.media && (
          <MediaLayer key={backgroundAudio} src={{ path: backgroundAudio, kind: 'audio' }} visible={false} media={media} muted={muted} onReport={onMediaReport} />
        )}
        {slide?.media && (
          <MediaLayer key={slide.media.path} src={slide.media} visible={showText} media={media} muted={muted} onReport={onMediaReport} />
        )}
        {showText && slide && !slide.image && !slide.media && <TextBlock key={`${slide.label}|${slide.text}`} text={slide.text} theme={t} />}
        {showText && footer.length > 0 && <Footer lines={footer} theme={t} />}
        {alert && (
          <div className={`alert-bar${alert.scroll ? ' scroll' : ''}`} style={{ [alert.position]: 0, color: alert.color, background: alert.background, fontSize: alert.size, fontFamily: t.main.family }}>
            {alert.scroll ? <span>{alert.text}</span> : alert.text}
          </div>
        )}
      </div>
    </div>
  )
}

function area(a: ThemeData['mainArea'], fallback: ThemeData['mainArea']): CSSProperties {
  const r = a.auto ? fallback : a
  return { left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }
}

function TextBlock({ text, theme }: { text: string; theme: ThemeData }) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState(theme.main.size)

  // shrink-to-fit: largest font size (<= theme size) at which the text fits the area
  useLayoutEffect(() => {
    const o = outer.current
    const i = inner.current
    if (!o || !i) return
    let lo = MIN_FONT
    let hi = theme.main.size
    i.style.fontSize = `${hi}px`
    if (i.scrollHeight <= o.clientHeight && i.scrollWidth <= o.clientWidth) { setSize(hi); return }
    for (let n = 0; n < 8 && hi - lo > 1; n++) {
      const mid = Math.floor((lo + hi) / 2)
      i.style.fontSize = `${mid}px`
      if (i.scrollHeight <= o.clientHeight && i.scrollWidth <= o.clientWidth) lo = mid
      else hi = mid
    }
    i.style.fontSize = `${lo}px`
    setSize(lo)
  }, [text, theme])

  const m = theme.main
  const shadows: string[] = []
  if (m.shadow.on) shadows.push(`${m.shadow.size}px ${m.shadow.size}px ${m.shadow.size * 1.5}px ${m.shadow.color}`)
  const style: CSSProperties = {
    ...area(theme.mainArea, DEFAULT_THEME.mainArea),
    justifyContent: theme.alignV === 'top' ? 'flex-start' : theme.alignV === 'bottom' ? 'flex-end' : 'center',
    animation: theme.transitions ? 'cp-fade var(--motion-slide-fade) ease' : undefined
  }
  const innerStyle: CSSProperties = {
    fontFamily: m.family, color: m.color, fontSize: size, fontWeight: m.weight ?? (m.bold ? 700 : 400), fontStyle: m.italic ? 'italic' : 'normal',
    lineHeight: `calc(1.2em + ${m.lineSpacing}px)`, textAlign: theme.alignH,
    textShadow: shadows.join(', ') || undefined,
    WebkitTextStroke: m.outline.on ? `${m.outline.size}px ${m.outline.color}` : undefined,
    paintOrder: 'stroke fill'
  }
  return (
    <div ref={outer} className="text-area" style={style}>
      <div ref={inner} className="text-inner" style={innerStyle} dangerouslySetInnerHTML={{ __html: renderTags(text) }} />
    </div>
  )
}

function Footer({ lines, theme }: { lines: string[]; theme: ThemeData }) {
  const f = theme.footer
  return (
    <div className="footer-area" style={{ ...area(theme.footerArea, DEFAULT_THEME.footerArea), fontFamily: f.family, color: f.color, fontSize: f.size, fontWeight: f.bold ? 700 : 400, fontStyle: f.italic ? 'italic' : 'normal', textAlign: theme.alignH === 'justify' ? 'left' : theme.alignH, lineHeight: 1.25 }}>
      {lines.map((l, i) => <div key={i} className="truncate">{l}</div>)}
    </div>
  )
}

/** Plays an audio/video item in step with the live transport (position + time since it was set). */
function MediaLayer({ src, visible, media, muted, onReport }: { src: NonNullable<Slide['media']>; visible: boolean; media?: LiveState['media']; muted: boolean; onReport?: Props['onMediaReport'] }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const sync = () => {
      const m = media ?? { playing: false, position: 0, at: Date.now(), duration: 0 }
      const target = m.playing ? m.position + (Date.now() - m.at) / 1000 : m.position
      if (Number.isFinite(el.duration) && Math.abs(el.currentTime - target) > 0.6) el.currentTime = Math.min(target, el.duration || target)
      if (m.playing && el.paused && !el.ended) el.play().catch(() => {})
      if (!m.playing && !el.paused) el.pause()
    }
    sync()
    const t = setInterval(sync, 2000)
    return () => clearInterval(t)
  }, [media?.playing, media?.position, media?.at])
  return (
    <video ref={ref} className="layer" src={mediaUrl(src.path)} muted={muted} playsInline preload="auto"
      style={{ objectFit: 'contain', width: '100%', height: '100%', opacity: visible && src.kind === 'video' ? 1 : 0 }}
      onLoadedMetadata={(e) => onReport?.(e.currentTarget.duration, false)}
      onEnded={(e) => onReport?.(e.currentTarget.duration, true)} />
  )
}

import { useEffect, useState } from 'react'
import { BellRing, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Image as ImageIcon, ListOrdered, Rows3, Square, Wifi, WifiOff } from 'lucide-react'
import { stripTags } from '@shared/tags'
import type { ServiceItem } from '@shared/types'
import { call } from '../api'
import { onConnection, type ConnState } from '../bridge'
import { useLiveState } from '../useLive'

type Tab = 'service' | 'slides' | 'alert'

/** S16–S18: phone remote over the church Wi-Fi. */
export function Remote() {
  const live = useLiveState()
  const [conn, setConn] = useState<ConnState>('connecting')
  const [tab, setTab] = useState<Tab>('slides')
  const [items, setItems] = useState<ServiceItem[]>([])
  const [auth, setAuth] = useState<{ needsPin: boolean; authed: boolean } | null>(null)
  const [pin, setPin] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [alertText, setAlertText] = useState('')

  useEffect(() => { document.title = 'ChurchPresenter remote'; return onConnection(setConn) }, [])
  useEffect(() => {
    if (conn !== 'open') return
    call<{ needsPin: boolean; authed: boolean }>('lan.whoami').then(setAuth).catch(() => {})
  }, [conn])
  useEffect(() => {
    if (conn === 'open') call<ServiceItem[]>('live.service').then(setItems).catch(() => {})
  }, [conn, live?.rev])

  const act = async (method: string, ...args: unknown[]) => {
    try { await call(method, ...args); setMsg(null) } catch (e) { setMsg((e as Error).message) }
  }
  const c = live?.live
  const slides = c?.item?.payload.slides ?? []
  const blank = live?.blank ?? 'none'

  if (auth?.needsPin && !auth.authed) {
    return (
      <div className="remote">
        <form className="col remote-pin" onSubmit={async (e) => {
          e.preventDefault()
          const r = await (window as any).cp.auth(pin)
          if (r.ok) setAuth({ needsPin: true, authed: true })
          else setMsg(r.error)
        }}>
          <h1>ChurchPresenter</h1>
          <label className="field"><span>PIN (set on the media PC under Settings ▸ Stage & OBS)</span>
            <input className="input" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} /></label>
          {msg && <div className="field-error" role="alert">{msg}</div>}
          <button className="btn primary">Connect</button>
        </form>
      </div>
    )
  }

  return (
    <div className="remote">
      <header className="remote-head">
        <span className={`badge${conn === 'open' ? ' ok' : ''}`}>{conn === 'open' ? <Wifi /> : <WifiOff />}{conn === 'open' ? 'Connected' : 'Reconnecting…'}</span>
        <span className="truncate grow">{c?.item?.title ?? 'Nothing live'}</span>
        {blank !== 'none' && <span className="badge live">Blanked</span>}
      </header>
      {msg && <div className="field-error remote-msg" role="alert">{msg}</div>}
      <main className="remote-body">
        {tab === 'service' && (
          <ul className="list">
            {items.length === 0 && <li className="empty">The service is empty.</li>}
            {items.map((it) => (
              <li key={it.id}>
                <button className={`remote-row${live?.serviceItemId === it.id ? ' is-live' : ''}`} onClick={() => { act('live.goLive', it, 0); setTab('slides') }}>
                  <span className="truncate">{it.title}</span>{live?.serviceItemId === it.id && <span className="chip live">LIVE</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        {tab === 'slides' && (
          <ol className="list">
            {slides.length === 0 && <li className="empty">Nothing is live. Pick something in Service.</li>}
            {slides.map((s, i) => (
              <li key={i}>
                <button className={`remote-row${i === c?.slide ? ' is-live' : ''}`} onClick={() => act('live.setSlide', 'live', i)}>
                  <span className="chip">{s.label.length > 8 ? s.label.split(' ').pop() : s.label}</span>
                  <span className="remote-slide">{stripTags(s.text)}</span>
                </button>
              </li>
            ))}
          </ol>
        )}
        {tab === 'alert' && (
          <form className="col" style={{ padding: 'var(--space-6)' }} onSubmit={(e) => { e.preventDefault(); if (alertText.trim()) { act('live.alert', alertText); setAlertText('') } }}>
            <label className="field"><span>Message on the screen</span><input className="input" value={alertText} onChange={(e) => setAlertText(e.target.value)} /></label>
            <button className="btn primary">Show</button>
            {live?.alert && <button type="button" className="btn" onClick={() => act('live.alert', '')}>Remove the current alert</button>}
          </form>
        )}
      </main>
      <nav className="remote-controls" aria-label="Live controls">
        <button className="btn" aria-label="Previous item" onClick={() => act('live.stepItem', -1)}><ChevronLeft /></button>
        <button className="btn" aria-label="Previous slide" onClick={() => act('live.prev')}><ChevronUp /></button>
        <button className="btn primary" aria-label="Next slide" onClick={() => act('live.next')}><ChevronDown /></button>
        <button className="btn" aria-label="Next item" onClick={() => act('live.stepItem', 1)}><ChevronRight /></button>
        <button className={`btn${blank === 'black' ? ' on-live' : ''}`} aria-pressed={blank === 'black'} aria-label="Blank to black" onClick={() => act('live.blank', 'black')}><Square /></button>
        <button className={`btn${blank === 'theme' ? ' on-live' : ''}`} aria-pressed={blank === 'theme'} aria-label="Background only" onClick={() => act('live.blank', 'theme')}><ImageIcon /></button>
      </nav>
      <nav className="remote-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'service'} className="tab" onClick={() => setTab('service')}><ListOrdered /> Service</button>
        <button role="tab" aria-selected={tab === 'slides'} className="tab" onClick={() => setTab('slides')}><Rows3 /> Slides</button>
        <button role="tab" aria-selected={tab === 'alert'} className="tab" onClick={() => setTab('alert')}><BellRing /> Alert</button>
      </nav>
    </div>
  )
}

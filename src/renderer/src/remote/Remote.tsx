import { useEffect, useState } from 'react'
import { BellRing, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Image as ImageIcon, ListOrdered, Palette, Play, Plus, Rows3, Search, Square, Wifi, WifiOff } from 'lucide-react'
import { stripTags } from '@shared/tags'
import type { ServiceItem, Settings, Song, SongSummary, Theme, VerseRange } from '@shared/types'
import { bibleItem, songItem } from '../items'
import { call } from '../api'
import { onConnection, type ConnState } from '../bridge'
import { useLiveState } from '../useLive'

type Tab = 'service' | 'slides' | 'search' | 'alert' | 'themes'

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
        {tab === 'search' && <RemoteSearch act={act} onLive={() => setTab('slides')} />}
        {tab === 'themes' && <RemoteThemes act={act} />}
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
        <button role="tab" aria-selected={tab === 'search'} className="tab" onClick={() => setTab('search')}><Search /> Find</button>
        <button role="tab" aria-selected={tab === 'alert'} className="tab" onClick={() => setTab('alert')}><BellRing /> Alert</button>
        <button role="tab" aria-selected={tab === 'themes'} className="tab" onClick={() => setTab('themes')}><Palette /> Theme</button>
      </nav>
    </div>
  )
}

type Act = (method: string, ...args: unknown[]) => Promise<void>

/** S19: find a song or a verse from the phone, then show it or add it to the service. */
function RemoteSearch({ act, onLive }: { act: Act; onLive(): void }) {
  const [kind, setKind] = useState<'songs' | 'bible'>('songs')
  const [q, setQ] = useState('')
  const [songs, setSongs] = useState<SongSummary[]>([])
  const [range, setRange] = useState<VerseRange | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const run = async () => {
    setErr(null)
    try {
      if (kind === 'songs') setSongs(await call<SongSummary[]>('songs.search', q, 'all'))
      else {
        const s = await call<Settings>('settings.get')
        setRange(await call<VerseRange>('bibles.lookup', s.defaultBibleId, q, s.secondBibleId))
      }
    } catch (e) { setErr((e as Error).message) }
  }
  const send = async (make: () => Promise<ServiceItem>, how: 'live' | 'add') => {
    const item = await make()
    if (how === 'live') { await act('live.goLive', item, 0); onLive() } else await act('service.add', item)
  }
  const fromSong = (id: string) => async () => songItem(await call<Song>('songs.get', id), await call<Settings>('settings.get'))
  return (
    <div className="col" style={{ padding: 'var(--space-5)' }}>
      <div className="row">
        <select className="select" aria-label="What to find" value={kind} onChange={(e) => { setKind(e.target.value as 'songs' | 'bible'); setErr(null) }}>
          <option value="songs">Songs</option><option value="bible">Bible</option>
        </select>
        <input className="input grow" value={q} placeholder={kind === 'songs' ? 'Title or words' : 'Jean 3.16'} aria-label="Search" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run()} />
        <button className="btn primary" onClick={run}>Find</button>
      </div>
      {err && <div className="field-error" role="alert">{err}</div>}
      {kind === 'songs' && songs.map((r) => (
        <div key={r.id} className="row remote-hit">
          <div className="grow"><div className="row-title">{r.title}</div><div className="row-sub">{r.authors}</div></div>
          <button className="btn icon live" aria-label={`Show ${r.title} live`} onClick={() => send(fromSong(r.id), 'live')}><Play /></button>
          <button className="btn icon" aria-label={`Add ${r.title} to the service`} onClick={() => send(fromSong(r.id), 'add')}><Plus /></button>
        </div>
      ))}
      {kind === 'bible' && range && (
        <div className="col remote-hit">
          <div className="row"><strong className="grow">{range.label}</strong>
            <button className="btn icon live" aria-label="Show live" onClick={async () => send(async () => bibleItem(range, await call<Settings>('settings.get')), 'live')}><Play /></button>
            <button className="btn icon" aria-label="Add to the service" onClick={async () => send(async () => bibleItem(range, await call<Settings>('settings.get')), 'add')}><Plus /></button></div>
          {range.verses.map((v) => <div key={v.verse} className="row-sub"><sup>{v.verse}</sup> {v.text}</div>)}
        </div>
      )}
    </div>
  )
}

/** S20: switch the default theme from the phone. */
function RemoteThemes({ act }: { act: Act }) {
  const [themes, setThemes] = useState<Theme[]>([])
  const [current, setCurrent] = useState<string | null>(null)
  const load = () => Promise.all([call<Theme[]>('themes.list'), call<Settings>('settings.get')]).then(([t, s]) => { setThemes(t); setCurrent(s.globalThemeId) }).catch(() => {})
  useEffect(() => { load() }, [])
  return (
    <ul className="list">
      {themes.map((t) => (
        <li key={t.id}><button className={`remote-row${t.id === current ? ' is-live' : ''}`} onClick={async () => { await act('themes.setGlobal', t.id); load() }}>
          <span className="grow">{t.name}</span>{t.id === current && <span className="chip live">Default</span>}
        </button></li>
      ))}
      <li className="row-sub" style={{ padding: 'var(--space-5)' }}>Songs or items with their own theme keep it.</li>
    </ul>
  )
}

import { useEffect, useState } from 'react'
import { BookOpen, Eye, Play, Plus, Search } from 'lucide-react'
import type { BibleLayout, ScriptureRef, VerseRange } from '@shared/types'
import { ApiError, call } from '../api'
import { attempt, useStore } from '../store'
import { sendBible } from './actions'

interface Hit { ref: ScriptureRef; label: string; text: string }

export function LibraryBible() {
  const { bibles, settings, updateSettings } = useStore()
  const [q, setQ] = useState('')
  const [range, setRange] = useState<VerseRange | null>(null)
  const [hits, setHits] = useState<Hit[] | null>(null)
  const [error, setError] = useState<{ text: string; examples?: string[] } | null>(null)
  const bibleId = settings?.defaultBibleId ?? bibles[0]?.id ?? ''
  const secondId = settings?.secondBibleId ?? ''

  // re-run the current reference when the version changes
  useEffect(() => { if (range) find(range.ref) }, [bibleId, secondId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function find(override?: ScriptureRef, text: string = q) {
    setError(null)
    if (!override && !text.trim()) return
    try {
      const r = await call<VerseRange>('bibles.lookup', bibleId, override ?? text, secondId || null)
      setRange(r)
      setHits(null)
    } catch (e) {
      // not a reference: fall back to a words search
      if (!override && e instanceof ApiError && e.message.includes("doesn't look like")) {
        const h = await attempt(() => call<Hit[]>('bibles.searchText', bibleId, text, 'all'))
        setRange(null)
        setHits(h ?? [])
        if (h && h.length === 0) setError({ text: `Nothing found for “${text}”. Try a reference such as:`, examples: (e as ApiError).examples })
      } else setError({ text: (e as Error).message, examples: (e as ApiError).examples })
    }
  }

  const openHit = async (h: Hit, target: 'preview' | 'live' | 'add') => {
    const r = await attempt(() => call<VerseRange>('bibles.lookup', bibleId, h.ref, secondId || null))
    if (r) sendBible(r, target)
  }

  if (!bibles.length) return <div className="empty"><BookOpen /><span>No Bibles installed yet.</span></div>

  return (
    <>
      <div className="toolbar">
        <select className="select grow" aria-label="Bible version" value={bibleId} onChange={(e) => attempt(() => updateSettings({ defaultBibleId: e.target.value }))}>
          {bibles.map((b) => <option key={b.id} value={b.id}>{b.abbreviation} · {b.name}</option>)}
        </select>
        <select className="select grow" aria-label="Second version" value={secondId} onChange={(e) => attempt(() => updateSettings({ secondBibleId: e.target.value || null }))}>
          <option value="">No second version</option>
          {bibles.filter((b) => b.id !== bibleId).map((b) => <option key={b.id} value={b.id}>+ {b.abbreviation}</option>)}
        </select>
      </div>
      <div className="toolbar">
        <Search size={14} className="muted" aria-hidden />
        <input className="input grow" type="search" placeholder="John 3:16, Jean 3.16 or words" aria-label="Reference or words" value={q}
          onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && find()} />
        <button className="btn" onClick={() => find()}>Find</button>
      </div>
      <div className="toolbar">
        <label className="row" style={{ gap: 'var(--space-3)' }}>
          <span className="muted">Layout</span>
          <select className="select" value={settings?.bibleLayout} onChange={(e) => attempt(async () => { await updateSettings({ bibleLayout: e.target.value as BibleLayout }) })}>
            <option value="verse-per-slide">One verse per slide</option>
            <option value="verse-per-line">Verse per line</option>
            <option value="continuous">Continuous</option>
          </select>
        </label>
      </div>
      <div className="pane-body">
        {error && (
          <div className="empty" role="alert">
            <span>{error.text}</span>
            {error.examples && <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>{error.examples.map((x) => <button key={x} className="btn ghost" onClick={() => { setQ(x); find(undefined, x) }}>{x}</button>)}</div>}
          </div>
        )}
        {range && (
          <>
            <div className="toolbar" style={{ position: 'sticky', top: 0, background: 'var(--c-surface)', zIndex: 1 }}>
              <div className="grow row-title truncate">{range.label} <span className="muted">{range.bible.abbreviation}{range.second ? ` + ${range.second.bible.abbreviation}` : ''}</span></div>
              <button className="btn icon" aria-label="Preview" title="Preview" onClick={() => sendBible(range, 'preview')}><Eye /></button>
              <button className="btn icon live" aria-label="Go live" title="Go live" onClick={() => sendBible(range, 'live')}><Play /></button>
              <button className="btn icon" aria-label="Add to service" title="Add to service" onClick={() => sendBible(range, 'add')}><Plus /></button>
            </div>
            <ul className="list">
              {range.verses.map((v) => (
                <li key={v.verse} className="list-row" onDoubleClick={() => sendBible(range, 'live')}>
                  <span className="chip">{v.verse}</span>
                  <span className="grow">{v.text}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {hits && hits.length > 0 && (
          <ul className="list" aria-label="Search results">
            {hits.map((h) => (
              <li key={h.label} className="list-row" tabIndex={0} onClick={() => openHit(h, 'preview')} onDoubleClick={() => openHit(h, 'live')} onKeyDown={(e) => e.key === 'Enter' && openHit(h, 'live')}>
                <div className="grow"><div className="row-title">{h.label}</div><div className="row-sub">{h.text}</div></div>
                <div className="row-actions">
                  <button className="btn icon ghost" aria-label={`Go live with ${h.label}`} title="Go live" onClick={(e) => { e.stopPropagation(); openHit(h, 'live') }}><Play /></button>
                  <button className="btn icon ghost" aria-label={`Add ${h.label} to service`} title="Add to service" onClick={(e) => { e.stopPropagation(); openHit(h, 'add') }}><Plus /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {!range && !hits && !error && <div className="empty"><BookOpen /><span>Type a reference in English or French and press Enter.</span></div>}
      </div>
    </>
  )
}

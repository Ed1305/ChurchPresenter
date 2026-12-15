import { useEffect, useState } from 'react'
import { BookOpen, Eye, FileUp, Pencil, Play, Plus, Search, Trash2 } from 'lucide-react'
import { BOOKS } from '@shared/books'
import type { BibleLayout, ScriptureRef, VerseRange } from '@shared/types'
import { ApiError, call } from '../api'
import { attempt, useStore } from '../store'
import { dragProps, sendBible } from './actions'
import { ReadHistory } from './ReadHistory'

interface Hit { ref: ScriptureRef; label: string; text: string }

export function LibraryBible() {
  const { bibles, settings, updateSettings, setModal } = useStore()
  const [mode, setMode] = useState<'find' | 'select' | 'read'>('find')
  const [words, setWords] = useState<'all' | 'any'>('all')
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
        const h = await attempt(() => call<Hit[]>('bibles.searchText', bibleId, text, words))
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

  if (!bibles.length) return <div className="empty"><BookOpen /><span>No Bibles installed yet.</span><button className="btn" onClick={() => setModal({ kind: 'bible-import' })}><FileUp /> Add a Bible</button></div>
  const current = bibles.find((b) => b.id === bibleId)
  const removeBible = () => {
    if (!current || !confirm(`Remove ${current.name} from this computer? Services that already use its verses keep them.`)) return
    attempt(async () => {
      await call('bibles.delete', current.id)
      const s = useStore.getState().settings!
      const rest = bibles.filter((b) => b.id !== current.id)
      await updateSettings({
        defaultBibleId: rest[0]?.id ?? null,
        secondBibleId: s.secondBibleId === current.id ? null : s.secondBibleId,
        detect: { ...s.detect, bibleEn: s.detect.bibleEn === current.id ? rest.find((b) => b.language === 'en')?.id ?? null : s.detect.bibleEn, bibleFr: s.detect.bibleFr === current.id ? rest.find((b) => b.language === 'fr')?.id ?? null : s.detect.bibleFr }
      })
      await useStore.getState().loadAll()
      setRange(null)
    })
  }

  return (
    <>
      <div className="toolbar">
        <select className="select grow" aria-label="Bible version" value={bibleId} onChange={(e) => attempt(() => {
          // with both languages on, choosing the French Bible pairs it with the English one and vice versa
          const pick = bibles.find((b) => b.id === e.target.value)
          const s = useStore.getState().settings!
          const partner = !s.dualLanguage || !pick ? null : pick.language === 'fr' ? s.detect.bibleEn : pick.language === 'en' ? s.detect.bibleFr : null
          return updateSettings({ defaultBibleId: e.target.value, ...(partner && partner !== pick?.id ? { secondBibleId: partner } : {}) })
        })}>
          {bibles.map((b) => <option key={b.id} value={b.id}>{b.abbreviation} · {b.name}</option>)}
        </select>
        <select className="select grow" aria-label="Second version" value={secondId} onChange={(e) => attempt(() => updateSettings({ secondBibleId: e.target.value || null }))}>
          <option value="">No second version</option>
          {bibles.filter((b) => b.id !== bibleId).map((b) => <option key={b.id} value={b.id}>+ {b.abbreviation}</option>)}
        </select>
        <button className="btn icon" aria-label="Add a Bible" title="Add a Bible from a file" onClick={() => setModal({ kind: 'bible-import' })}><FileUp /></button>
        <button className="btn icon" aria-label="Edit Bible details" title="Name, language, copyright" onClick={() => current && setModal({ kind: 'bible-edit', id: current.id })}><Pencil /></button>
        <button className="btn icon danger" aria-label="Remove this Bible" title="Remove this Bible" onClick={removeBible}><Trash2 /></button>
      </div>
      <div className="tabs" role="tablist" aria-label="Search mode">
        <button className="tab" role="tab" aria-selected={mode === 'find'} onClick={() => setMode('find')}>Find</button>
        <button className="tab" role="tab" aria-selected={mode === 'select'} onClick={() => setMode('select')}>Pick from lists</button>
        <button className="tab" role="tab" aria-selected={mode === 'read'} onClick={() => setMode('read')}>Read</button>
      </div>
      {mode === 'read' ? <ReadHistory /> : <>
      {mode === 'select' && current && <SelectRef bibleId={bibleId} language={current.language} onPick={(ref) => find(ref)} />}
      {mode === 'find' && <div className="toolbar">
        <Search size={14} className="muted" aria-hidden />
        <input className="input grow" type="search" placeholder="John 3:16, Jean 3.16 or words" aria-label="Reference or words" value={q}
          onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && find()} />
        <select className="select" aria-label="Words to match" title="For word searches" value={words} onChange={(e) => setWords(e.target.value as 'all' | 'any')}>
          <option value="all">All words</option><option value="any">Any word</option>
        </select>
        <button className="btn" onClick={() => find()}>Find</button>
      </div>}
      <div className="toolbar">
        <label className="row" style={{ gap: 'var(--space-3)' }}>
          <span className="muted">Layout</span>
          <select className="select" value={settings?.bibleLayout} onChange={(e) => attempt(async () => { await updateSettings({ bibleLayout: e.target.value as BibleLayout }) })}>
            <option value="verse-per-slide">One verse per slide</option>
            <option value="verse-per-line">Verse per line</option>
            <option value="continuous">Continuous</option>
            <option value="continuous-whole">Continuous, whole verses</option>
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
            <div className="toolbar" style={{ position: 'sticky', top: 0, background: 'var(--c-surface)', zIndex: 1 }} {...dragProps({ kind: 'bible', bibleId, ref: range.ref, secondId: secondId || null })} title="Drag into the service">
              <div className="grow row-title truncate">{range.label} <span className="muted">{range.bible.abbreviation}{range.second ? ` + ${range.second.bible.abbreviation}` : ''}</span></div>
              <button className="btn icon" aria-label="Preview" title="Preview" onClick={() => sendBible(range, 'preview')}><Eye /></button>
              <button className="btn icon live" aria-label="Go live" title="Go live" onClick={() => sendBible(range, 'live')}><Play /></button>
              <button className="btn icon" aria-label="Add to service" title="Add to service" onClick={() => sendBible(range, 'add')}><Plus /></button>
            </div>
            {range.notice && <div className="field-error" role="status" style={{ padding: 'var(--space-2) var(--space-3)' }}>{range.notice}</div>}
            <ul className="list">
              {range.verses.map((v) => (
                <li key={v.verse} className="list-row" onDoubleClick={() => sendBible(range, 'live')}>
                  <span className="chip">{v.verse}</span>
                  <span className="grow">{v.text}
                    {range.second && <span className="row-sub" style={{ display: 'block', fontStyle: 'italic' }}>{range.second.verses.find((x) => x.verse === v.verse)?.text}</span>}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {hits && hits.length > 0 && (
          <ul className="list" aria-label="Search results">
            {hits.map((h) => (
              <li key={h.label} className="list-row" tabIndex={0} {...dragProps({ kind: 'bible', bibleId, ref: h.ref, secondId: secondId || null })} onClick={() => openHit(h, 'preview')} onDoubleClick={() => openHit(h, 'live')} onKeyDown={(e) => e.key === 'Enter' && openHit(h, 'live')}>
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
      </>}
    </>
  )
}

/** "Select" mode: book, chapter and verse range from drop-downs (no typing). */
function SelectRef({ bibleId, language, onPick }: { bibleId: string; language: string; onPick(ref: ScriptureRef): void }) {
  const [book, setBook] = useState(43)
  const [chapter, setChapter] = useState(1)
  const [from, setFrom] = useState(1)
  const [to, setTo] = useState(1)
  const [chapters, setChapters] = useState(21)
  const [verses, setVerses] = useState(51)
  useEffect(() => { call<number>('bibles.chapterCount', bibleId, book).then((n) => { setChapters(n); setChapter((c) => Math.min(c, n || 1)) }).catch(() => {}) }, [bibleId, book])
  useEffect(() => { call<number>('bibles.verseCount', bibleId, book, chapter).then((n) => { setVerses(n); setFrom(1); setTo(n) }).catch(() => {}) }, [bibleId, book, chapter])
  const nums = (n: number) => Array.from({ length: Math.max(0, n) }, (_, i) => i + 1)
  return (
    <div className="toolbar">
      <select className="select grow" aria-label="Book" value={book} onChange={(e) => { setBook(Number(e.target.value)); setChapter(1) }}>
        {BOOKS.map((b) => <option key={b.ref} value={b.ref}>{language === 'fr' ? b.fr : b.en}</option>)}
      </select>
      <select className="select" aria-label="Chapter" value={chapter} onChange={(e) => setChapter(Number(e.target.value))}>
        {nums(chapters).map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      <span className="muted">:</span>
      <select className="select" aria-label="From verse" value={from} onChange={(e) => { const v = Number(e.target.value); setFrom(v); if (to < v) setTo(v) }}>
        {nums(verses).map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      <span className="muted">to</span>
      <select className="select" aria-label="To verse" value={to} onChange={(e) => setTo(Number(e.target.value))}>
        {nums(verses).filter((n) => n >= from).map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      <button className="btn" onClick={() => onPick({ book, chapter, verseFrom: from, verseTo: to > from ? to : undefined })}>Show</button>
    </div>
  )
}

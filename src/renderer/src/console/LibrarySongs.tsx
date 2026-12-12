import { useCallback, useEffect, useState } from 'react'
import { BookUser, Copy, Eye, FileUp, Music, Pencil, Play, Plus, Search, Trash2 } from 'lucide-react'
import type { SongSearchField, SongSummary } from '@shared/types'
import { call } from '../api'
import { attempt, useStore } from '../store'
import { dragProps, sendSong } from './actions'

type Field = SongSearchField

export function LibrarySongs() {
  const [q, setQ] = useState('')
  const [field, setField] = useState<Field>('all')
  const [rows, setRows] = useState<SongSummary[] | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const modal = useStore((s) => s.modal)
  const setModal = useStore((s) => s.setModal)

  const search = useCallback(async () => {
    const r = await attempt(() => call<SongSummary[]>('songs.search', q, field))
    if (r) setRows(r)
  }, [q, field])

  // search as you type (debounced); refresh after the editor closes
  useEffect(() => { const t = setTimeout(search, 150); return () => clearTimeout(t) }, [search, modal])

  const del = async (id: string) => {
    const row = rows?.find((r) => r.id === id)
    if (!row || !confirm(`Delete "${row.title}"? Services that already contain it keep their copy.`)) return
    await attempt(() => call('songs.delete', [id]))
    setSel(null)
    search()
  }

  return (
    <>
      <div className="toolbar">
        <button className="btn primary" onClick={() => setModal({ kind: 'song' })}><Plus /> New song</button>
        <button className="btn icon" aria-label="Edit song" title="Edit song" disabled={!sel} onClick={() => sel && setModal({ kind: 'song', id: sel })}><Pencil /></button>
        <button className="btn icon" aria-label="Duplicate song" title="Duplicate song" disabled={!sel} onClick={() => sel && attempt(async () => { await call('songs.clone', sel); search() })}><Copy /></button>
        <button className="btn icon danger" aria-label="Delete song" title="Delete song" disabled={!sel} onClick={() => sel && del(sel)}><Trash2 /></button>
        <span className="grow" />
        <button className="btn icon" aria-label="Authors, topics and songbooks" title="Authors, topics and songbooks" onClick={() => setModal({ kind: 'maint' })}><BookUser /></button>
        <button className="btn icon" aria-label="Import songs" title="Import songs (OpenLyrics, CCLI SongSelect, text)" onClick={() => attempt(async () => {
          const r = await call<{ imported: string[]; skipped: { file: string; reason: string }[] } | null>('songs.importFiles')
          if (!r) return
          const toast = useStore.getState().toast
          toast(`Imported ${r.imported.length} song${r.imported.length === 1 ? '' : 's'}${r.skipped.length ? `, skipped ${r.skipped.length}` : ''}`, r.imported.length ? 'success' : 'info')
          r.skipped.slice(0, 3).forEach((x) => toast(`${x.file}: ${x.reason}`, 'error'))
          search()
        })}><FileUp /></button>
      </div>
      <div className="toolbar">
        <div className="row grow" style={{ gap: 'var(--space-2)' }}>
          <Search size={14} className="muted" aria-hidden />
          <input className="input grow" type="search" placeholder="Search songs" aria-label="Search songs" value={q}
            onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
        </div>
        <select className="select" aria-label="Search in" value={field} onChange={(e) => setField(e.target.value as Field)}>
          <option value="all">Everything</option>
          <option value="title">Titles</option>
          <option value="lyrics">Lyrics</option>
          <option value="author">Authors</option>
          <option value="topic">Topics</option>
          <option value="songbook">Songbook</option>
          <option value="copyright">Copyright</option>
          <option value="ccli">CCLI number</option>
          <option value="theme">Theme</option>
        </select>
      </div>
      <div className="pane-body">
        {rows && rows.length === 0 && (
          <div className="empty"><Music />{q ? <span>No songs match “{q}”.</span> : <span>Your song library is empty.</span>}
            <button className="btn" onClick={() => setModal({ kind: 'song' })}><Plus /> Add a song</button></div>
        )}
        <ul className="list" role="listbox" aria-label="Songs">
          {rows?.map((r) => (
            <li key={r.id} className="list-row" role="option" aria-selected={sel === r.id} tabIndex={0} {...dragProps({ kind: 'song', id: r.id })}
              onClick={() => { setSel(r.id); sendSong(r.id, 'preview') }}
              onDoubleClick={() => sendSong(r.id, 'live')}
              onKeyDown={(e) => { if (e.key === 'Enter') sendSong(r.id, 'live'); if (e.key === '+' ) sendSong(r.id, 'add') }}>
              <div className="grow">
                <div className="row-title truncate" title={r.title}>{r.title}</div>
                <div className="row-sub truncate">{r.authors || r.firstLine}</div>
              </div>
              <div className="row-actions">
                <button className="btn icon ghost" aria-label={`Preview ${r.title}`} title="Preview" onClick={(e) => { e.stopPropagation(); sendSong(r.id, 'preview') }}><Eye /></button>
                <button className="btn icon ghost" aria-label={`Show ${r.title} live`} title="Go live" onClick={(e) => { e.stopPropagation(); sendSong(r.id, 'live') }}><Play /></button>
                <button className="btn icon ghost" aria-label={`Add ${r.title} to service`} title="Add to service" onClick={(e) => { e.stopPropagation(); sendSong(r.id, 'add') }}><Plus /></button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

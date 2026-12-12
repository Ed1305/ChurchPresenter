import { useEffect, useState } from 'react'
import { Eye, Film, Music2, Play, Plus, Trash2, Upload } from 'lucide-react'
import { call } from '../api'
import { mediaItem, type MediaRow } from '../items'
import { attempt } from '../store'
import { sendItem, type Target } from './actions'

/** S01e: audio and video files (backing tracks, announcements video, countdowns). */
export function LibraryMedia() {
  const [rows, setRows] = useState<MediaRow[] | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const load = async () => {
    const [a, v] = await Promise.all([call<MediaRow[]>('media.list', 'audio'), call<MediaRow[]>('media.list', 'video')])
    setRows([...v, ...a].sort((x, y) => x.name.localeCompare(y.name)))
  }
  useEffect(() => { attempt(load) }, [])
  const send = (r: MediaRow, t: Target) => attempt(() => sendItem(mediaItem(r), t))

  return (
    <>
      <div className="toolbar">
        <button className="btn primary" onClick={() => attempt(async () => { await call('media.import', 'av', ''); await load() })}><Upload /> Add audio or video</button>
        <span className="grow" />
        <button className="btn icon danger" aria-label="Remove from the library" title="Remove from the library" disabled={!sel}
          onClick={() => sel && confirm('Remove this file from the library?') && attempt(async () => { await call('media.delete', [sel]); setSel(null); await load() })}><Trash2 /></button>
      </div>
      <div className="pane-body">
        {rows?.length === 0 && <div className="empty"><Film /><span>MP4 and WebM videos, MP3, WAV and M4A audio. Sound plays from the output screen's speakers.</span></div>}
        <ul className="list" role="listbox" aria-label="Audio and video">
          {rows?.map((r) => (
            <li key={r.id} className="list-row" role="option" aria-selected={sel === r.id} tabIndex={0}
              onClick={() => { setSel(r.id); send(r, 'preview') }} onDoubleClick={() => send(r, 'live')} onKeyDown={(e) => e.key === 'Enter' && send(r, 'live')}>
              {r.kind === 'audio' ? <Music2 size={16} className="muted" aria-hidden /> : <Film size={16} className="muted" aria-hidden />}
              <div className="grow"><div className="row-title truncate" title={r.name}>{r.name}</div><div className="row-sub">{r.kind === 'audio' ? 'Audio' : 'Video'}</div></div>
              <div className="row-actions">
                <button className="btn icon ghost" aria-label={`Preview ${r.name}`} title="Preview" onClick={(e) => { e.stopPropagation(); send(r, 'preview') }}><Eye /></button>
                <button className="btn icon ghost" aria-label={`Play ${r.name} live`} title="Go live" onClick={(e) => { e.stopPropagation(); send(r, 'live') }}><Play /></button>
                <button className="btn icon ghost" aria-label={`Add ${r.name} to service`} title="Add to service" onClick={(e) => { e.stopPropagation(); send(r, 'add') }}><Plus /></button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

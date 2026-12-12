import { useEffect, useState } from 'react'
import { Eye, Pencil, Play, Plus, StickyNote, Trash2 } from 'lucide-react'
import type { CustomSlideSet } from '@shared/types'
import { call } from '../api'
import { attempt, useStore } from '../store'
import { dragProps, sendCustom } from './actions'
import { LibraryPictures } from './LibraryPictures'
import { LibraryMedia } from './LibraryMedia'

export function LibraryCustom() {
  const [view, setView] = useState<'text' | 'pictures' | 'media'>('text')
  return (
    <>
      <div className="seg" role="radiogroup" aria-label="Slide kind">
        <button className={`btn${view === 'text' ? ' on' : ' ghost'}`} role="radio" aria-checked={view === 'text'} onClick={() => setView('text')}>Text slides</button>
        <button className={`btn${view === 'pictures' ? ' on' : ' ghost'}`} role="radio" aria-checked={view === 'pictures'} onClick={() => setView('pictures')}>Pictures</button>
        <button className={`btn${view === 'media' ? ' on' : ' ghost'}`} role="radio" aria-checked={view === 'media'} onClick={() => setView('media')}>Audio/video</button>
      </div>
      {view === 'text' ? <TextSlides /> : view === 'pictures' ? <LibraryPictures /> : <LibraryMedia />}
    </>
  )
}

function TextSlides() {
  const [rows, setRows] = useState<CustomSlideSet[] | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const modal = useStore((s) => s.modal)
  const setModal = useStore((s) => s.setModal)
  const load = () => attempt(() => call<CustomSlideSet[]>('custom.list', '')).then((r) => r && setRows(r))
  useEffect(() => { load() }, [modal])

  return (
    <>
      <div className="toolbar">
        <button className="btn primary" onClick={() => setModal({ kind: 'custom' })}><Plus /> New slides</button>
        <button className="btn icon" aria-label="Edit slides" title="Edit" disabled={!sel} onClick={() => sel && setModal({ kind: 'custom', id: sel })}><Pencil /></button>
        <button className="btn icon danger" aria-label="Delete slides" title="Delete" disabled={!sel}
          onClick={() => sel && confirm('Delete these slides?') && attempt(async () => { await call('custom.delete', [sel]); setSel(null); load() })}><Trash2 /></button>
      </div>
      <div className="pane-body">
        {rows?.length === 0 && <div className="empty"><StickyNote /><span>Announcements, liturgy and welcome slides live here.</span><button className="btn" onClick={() => setModal({ kind: 'custom' })}><Plus /> Make slides</button></div>}
        <ul className="list" role="listbox" aria-label="Slides">
          {rows?.map((r) => (
            <li key={r.id} className="list-row" role="option" aria-selected={sel === r.id} tabIndex={0} {...dragProps({ kind: 'custom', id: r.id })}
              onClick={() => { setSel(r.id); sendCustom(r.id, 'preview') }} onDoubleClick={() => sendCustom(r.id, 'live')}
              onKeyDown={(e) => e.key === 'Enter' && sendCustom(r.id, 'live')}>
              <div className="grow"><div className="row-title truncate">{r.title}</div><div className="row-sub">{r.slides.length} slide{r.slides.length === 1 ? '' : 's'}</div></div>
              <div className="row-actions">
                <button className="btn icon ghost" aria-label={`Preview ${r.title}`} title="Preview" onClick={(e) => { e.stopPropagation(); sendCustom(r.id, 'preview') }}><Eye /></button>
                <button className="btn icon ghost" aria-label={`Show ${r.title} live`} title="Go live" onClick={(e) => { e.stopPropagation(); sendCustom(r.id, 'live') }}><Play /></button>
                <button className="btn icon ghost" aria-label={`Add ${r.title} to service`} title="Add to service" onClick={(e) => { e.stopPropagation(); sendCustom(r.id, 'add') }}><Plus /></button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

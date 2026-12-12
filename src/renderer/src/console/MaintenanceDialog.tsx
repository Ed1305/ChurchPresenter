import { useEffect, useState } from 'react'
import { Check, Pencil, Trash2 } from 'lucide-react'
import { call } from '../api'
import { Modal } from '../components/Modal'
import { attempt } from '../store'

type Kind = 'author' | 'topic' | 'songbook'
interface Row { id: string; name: string; uses: number }
const LABEL: Record<Kind, string> = { author: 'Authors', topic: 'Topics', songbook: 'Songbooks' }

/** S05: authors, topics and songbooks. */
export function MaintenanceDialog({ onClose }: { onClose(): void }) {
  const [kind, setKind] = useState<Kind>('author')
  const [rows, setRows] = useState<Row[]>([])
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null)
  const load = () => attempt(() => call<Row[]>('songs.maint', kind)).then((r) => r && setRows(r))
  useEffect(() => { load(); setEdit(null) }, [kind])
  return (
    <Modal small title="Authors, topics and songbooks" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <div className="tabs" role="tablist">
        {(Object.keys(LABEL) as Kind[]).map((k) => <button key={k} className="tab" role="tab" aria-selected={kind === k} onClick={() => setKind(k)}>{LABEL[k]}</button>)}
      </div>
      {rows.length === 0 && <div className="empty">None yet. They are added from the song editor.</div>}
      <ul className="list">
        {rows.map((r) => (
          <li key={r.id} className="list-row">
            {edit?.id === r.id
              ? <input className="input grow" autoFocus value={edit.name} aria-label="New name" onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Enter') attempt(async () => { await call('songs.maintRename', kind, r.id, edit.name); setEdit(null); load() }) }} />
              : <span className="grow truncate">{r.name}</span>}
            <span className="chip" title="Songs using it">{r.uses}</span>
            {edit?.id === r.id
              ? <button className="btn icon" aria-label="Save name" onClick={() => attempt(async () => { await call('songs.maintRename', kind, r.id, edit.name); setEdit(null); load() })}><Check /></button>
              : <button className="btn icon ghost" aria-label={`Rename ${r.name}`} onClick={() => setEdit({ id: r.id, name: r.name })}><Pencil /></button>}
            <button className="btn icon ghost danger" aria-label={`Delete ${r.name}`} disabled={r.uses > 0} title={r.uses > 0 ? 'Still used by songs' : 'Delete'}
              onClick={() => attempt(async () => { await call('songs.maintDelete', kind, r.id); load() })}><Trash2 /></button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

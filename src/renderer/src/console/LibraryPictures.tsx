import { useEffect, useMemo, useState } from 'react'
import { Eye, ImagePlus, Images, Play, Plus, Trash2, Wallpaper } from 'lucide-react'
import { call, mediaUrl } from '../api'
import { picturesItem, type PictureRow } from '../items'
import { attempt } from '../store'
import { sendItem, type Target } from './actions'

/** S01d: pictures library. Select several (Ctrl/Shift-click) to show them as one slideshow item. */
export function LibraryPictures() {
  const [rows, setRows] = useState<PictureRow[] | null>(null)
  const [sel, setSel] = useState<string[]>([])
  const [group, setGroup] = useState('')
  const [anchor, setAnchor] = useState<number | null>(null)
  const load = () => attempt(() => call<PictureRow[]>('media.list', 'image')).then((r) => r && setRows(r))
  useEffect(() => { load() }, [])

  const groups = useMemo(() => [...new Set((rows ?? []).map((r) => r.group))], [rows])
  const picked = (rows ?? []).filter((r) => sel.includes(r.id))
  const send = (target: Target, list = picked) => {
    if (!list.length) return
    const title = list.length === 1 ? list[0].name : list[0].group || `${list.length} pictures`
    attempt(() => sendItem(picturesItem(list, title), target))
  }
  const click = (e: React.MouseEvent, i: number, r: PictureRow) => {
    const flat = rows ?? []
    if (e.shiftKey && anchor !== null) {
      const [a, b] = [Math.min(anchor, i), Math.max(anchor, i)]
      setSel(flat.slice(a, b + 1).map((x) => x.id))
    } else if (e.ctrlKey || e.metaKey) {
      setSel((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]))
      setAnchor(i)
    } else {
      setSel([r.id])
      setAnchor(i)
      send('preview', [r])
    }
  }

  return (
    <>
      <div className="toolbar">
        <input className="input grow" list="cp-groups" placeholder="Group (optional)" aria-label="Group for new pictures" value={group} onChange={(e) => setGroup(e.target.value)} />
        <datalist id="cp-groups">{groups.filter(Boolean).map((g) => <option key={g} value={g} />)}</datalist>
        <button className="btn primary" onClick={() => attempt(async () => { await call('media.import', 'image', group); load() })}><ImagePlus /> Add</button>
      </div>
      <div className="toolbar">
        <span className="muted grow">{sel.length ? `${sel.length} selected` : 'Ctrl-click to pick several'}</span>
        <button className="btn icon" aria-label="Preview selected" title="Preview" disabled={!sel.length} onClick={() => send('preview')}><Eye /></button>
        <button className="btn icon live" aria-label="Show selected live" title="Go live" disabled={!sel.length} onClick={() => send('live')}><Play /></button>
        <button className="btn icon" aria-label="Add selected to service" title="Add to service" disabled={!sel.length} onClick={() => send('add')}><Plus /></button>
        <button className="btn icon" aria-label="Use as the live background" title="Use as the live background (words stay on top)" disabled={picked.length !== 1}
          onClick={() => attempt(() => call('live.setBackground', picked[0].path))}><Wallpaper /></button>
        <button className="btn icon danger" aria-label="Remove selected pictures" title="Remove from the library" disabled={!sel.length}
          onClick={() => confirm(`Remove ${sel.length} picture(s) from the library?`) && attempt(async () => { await call('media.delete', sel); setSel([]); load() })}><Trash2 /></button>
      </div>
      <div className="pane-body">
        {rows?.length === 0 && <div className="empty"><Images /><span>Add announcement graphics, photos or song backgrounds.</span></div>}
        {groups.map((g) => (
          <section key={g || '-'}>
            <div className="group-head row">
              <span className="pane-title grow">{g || 'No group'}</span>
              <button className="btn ghost" onClick={() => setSel((rows ?? []).filter((r) => r.group === g).map((r) => r.id))}>Select all</button>
            </div>
            <ul className="pic-grid" role="listbox" aria-multiselectable="true" aria-label={g || 'Pictures'}>
              {(rows ?? []).map((r, i) => r.group !== g ? null : (
                <li key={r.id} role="option" aria-selected={sel.includes(r.id)} tabIndex={0} className="pic" title={r.name}
                  onClick={(e) => click(e, i, r)} onDoubleClick={() => send('live', [r])}
                  onKeyDown={(e) => { if (e.key === 'Enter') send('live', picked.length ? picked : [r]) }}>
                  <img src={mediaUrl(r.path)} alt={r.name} loading="lazy" />
                  <span className="truncate">{r.name}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}

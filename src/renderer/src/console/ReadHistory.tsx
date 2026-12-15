import { useCallback, useEffect, useState } from 'react'
import { Eye, History, Play, Plus, RefreshCw, X } from 'lucide-react'
import { dayHeading, localDay } from '@shared/verse-detect/approval'
import type { ShownHistoryRow, VerseRange } from '@shared/types'
import { bibleItem } from '../items'
import { call } from '../api'
import { attempt, useStore } from '../store'
import { sendItem, type Target } from './actions'

/** Groups rows (already newest first) by local day. */
function byDay(rows: ShownHistoryRow[]): { day: string; rows: ShownHistoryRow[] }[] {
  const out: { day: string; rows: ShownHistoryRow[] }[] = []
  for (const r of rows) {
    const day = localDay(r.shownAt)
    const last = out[out.length - 1]
    if (last && last.day === day) last.rows.push(r)
    else out.push({ day, rows: [r] })
  }
  return out
}

/** Every passage that went live, newest first, from every service. Show any of them again in one click. */
export function ReadHistory() {
  const [rows, setRows] = useState<ShownHistoryRow[] | null>(null)
  // reload whenever something new goes live
  const liveId = useStore((s) => s.live?.live.item?.id)
  const load = useCallback(() => attempt(async () => setRows(await call<ShownHistoryRow[]>('shown.recent', 200))), [])
  useEffect(() => { load() }, [load, liveId])

  // a fresh id, so it can be added to the service again without clashing with the first copy
  const use = (r: ShownHistoryRow, target: Target) => attempt(async () => {
    const p = r.item.payload
    // online passages (ESV) keep only their reference here: read the text again
    if (!p.slides.length && p.bibleId && p.bibleRef) {
      return sendItem(bibleItem(await call<VerseRange>('bibles.lookup', p.bibleId, p.bibleRef, p.secondBibleId ?? null), useStore.getState().settings!), target)
    }
    return sendItem({ ...r.item, id: crypto.randomUUID() }, target)
  })
  const remove = (r: ShownHistoryRow) => attempt(async () => { await call('shown.remove', r.id); load() })

  if (!rows) return <div className="pane-body"><div className="empty"><span>Loading…</span></div></div>
  return (
    <>
      <div className="toolbar">
        <span className="muted grow">Passages that were on screen, newest first</span>
        <button className="btn icon ghost" aria-label="Refresh" title="Refresh" onClick={load}><RefreshCw /></button>
      </div>
      <div className="pane-body">
        {rows.length === 0 && <div className="empty"><History /><span>Nothing read yet. Every passage that goes live is listed here, so you can show it again.</span></div>}
        {byDay(rows).map((g) => (
          <section key={g.day} aria-label={dayHeading(g.day)}>
            <h3 className="history-day">{dayHeading(g.day)}</h3>
            <ul className="list">
              {g.rows.map((r) => (
                <li key={r.id} className="list-row history-row" tabIndex={0} title="Click to preview, double-click to show it again"
                  onClick={() => use(r, 'preview')} onDoubleClick={() => use(r, 'live')} onKeyDown={(e) => { if (e.key === 'Enter') use(r, 'live') }}>
                  <div className="col grow" style={{ gap: 0, minWidth: 0 }}>
                    <span className="truncate">{r.title}</span>
                    <span className="row-sub truncate">{new Date(r.shownAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <button className="btn icon ghost" aria-label={`Preview ${r.title}`} title="Preview" onClick={(e) => { e.stopPropagation(); use(r, 'preview') }}><Eye /></button>
                  <button className="btn icon live" aria-label={`Show ${r.title} again`} title="Show it again" onClick={(e) => { e.stopPropagation(); use(r, 'live') }}><Play /></button>
                  <button className="btn icon ghost" aria-label={`Add ${r.title} to the service`} title="Add to service" onClick={(e) => { e.stopPropagation(); use(r, 'add') }}><Plus /></button>
                  <button className="btn icon ghost" aria-label={`Remove ${r.title} from this list`} title="Remove from this list" onClick={(e) => { e.stopPropagation(); remove(r) }}><X /></button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}

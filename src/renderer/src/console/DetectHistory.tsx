import { useCallback, useEffect, useState } from 'react'
import { Eye, History, Play, RefreshCw } from 'lucide-react'
import { formatRef } from '@shared/verse-detect/parse'
import { confidenceLevel, dayHeading, groupByDay, HISTORY_ACTION_LABEL, type DetectionHistoryRow } from '@shared/verse-detect/approval'
import { call } from '../api'
import { detectEngine } from '../detect/engine'
import { attempt, useStore } from '../store'

const LIMIT = 100

/** Earlier detections from the database (every service), newest first. Click a row to preview it. */
export function DetectHistory() {
  const [rows, setRows] = useState<DetectionHistoryRow[] | null>(null)
  // refresh whenever a new verse is detected or acted on in this session
  const detections = useStore((s) => s.detections)
  const load = useCallback(() => attempt(async () => setRows(await call<DetectionHistoryRow[]>('detect.history', LIMIT))), [])
  useEffect(() => { load() }, [load, detections])

  const show = (r: DetectionHistoryRow, action: 'preview' | 'live') => attempt(async () => {
    await detectEngine.showFromHistory(r, action)
    useStore.getState().toast(`${formatRef(r, r.language)} ${action === 'live' ? 'is on screen' : 'is in preview'}`, 'success')
    load()
  })

  if (!rows) return <div className="empty"><span>Loading…</span></div>
  return (
    <>
      <div className="toolbar">
        <span className="muted grow">Last {LIMIT} verses heard, from every service</span>
        <button className="btn icon ghost" aria-label="Refresh history" title="Refresh" onClick={load}><RefreshCw /></button>
      </div>
      <div className="pane-body">
        {rows.length === 0 && <div className="empty"><History /><span>No verses have been detected yet. They will be listed here after the first sermon.</span></div>}
        {groupByDay(rows).map((g) => (
          <section key={g.day} aria-label={dayHeading(g.day)}>
            <h3 className="history-day">{dayHeading(g.day)}</h3>
            <ul className="list">
              {g.rows.map((r) => {
                const ref = formatRef(r, r.language)
                const done = HISTORY_ACTION_LABEL[r.action]
                return (
                  <li key={r.id} className="list-row history-row" tabIndex={0} title={`Heard: “${r.phrase}”. Click to preview.`}
                    onClick={() => show(r, 'preview')} onKeyDown={(e) => { if (e.key === 'Enter') show(r, 'preview') }}>
                    <div className="col grow" style={{ gap: 0, minWidth: 0 }}>
                      <span className="truncate">{ref}</span>
                      <span className="row-sub truncate">{new Date(r.detectedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {r.language.toUpperCase()}{done ? ` · ${done}` : ''}</span>
                    </div>
                    <span className={`chip conf-${confidenceLevel(r.confidence)}`} title="How sure the match was">{Math.round(r.confidence * 100)}%</span>
                    <button className="btn icon ghost" aria-label={`Preview ${ref}`} title="Preview" onClick={(e) => { e.stopPropagation(); show(r, 'preview') }}><Eye /></button>
                    <button className="btn icon live" aria-label={`Show ${ref} on screen`} title="Show on screen" onClick={(e) => { e.stopPropagation(); show(r, 'live') }}><Play /></button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}

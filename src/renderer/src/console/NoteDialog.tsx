import { useState } from 'react'
import { Modal } from '../components/Modal'
import { useStore } from '../store'

/** S10: note on a service item (shown as a tooltip and on the stage view). */
export function NoteDialog({ id, onClose }: { id: string; onClose(): void }) {
  const item = useStore((s) => s.service.items.find((i) => i.id === id))
  const updateItem = useStore((s) => s.updateItem)
  const [text, setText] = useState(item?.notes ?? '')
  const [title, setTitle] = useState(item?.title ?? '')
  const [start, setStart] = useState(() => { const t = item?.payload.startAt ?? 0; return t ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '' })
  // "1:30" or "90" -> 90 seconds
  const startSeconds = () => { const p = start.trim().split(':').map(Number); return p.some(isNaN) ? 0 : p.reduce((a, b) => a * 60 + b, 0) }
  if (!item) return null
  return (
    <Modal small title="Item details" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={() => { updateItem(id, { notes: text.trim(), title: title.trim() || item.title, ...(item.kind === 'media' ? { payload: { ...item.payload, startAt: startSeconds() } } : {}) }); onClose() }}>Save</button></>}>
      <label className="field"><span>Name in the service</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      {item.kind === 'media' && <label className="field"><span>Start at (minutes:seconds)</span><input className="input" placeholder="0:00" value={start} onChange={(e) => setStart(e.target.value)} /></label>}
      <span className="muted">Note (shown on the stage view and as a tooltip)</span>
      <textarea className="textarea" rows={4} value={text} aria-label="Note" onChange={(e) => setText(e.target.value)} placeholder="For example: worship leader repeats the chorus twice" />
    </Modal>
  )
}

import { useEffect, useState } from 'react'
import { Save, Trash2 } from 'lucide-react'
import { call } from '../api'
import { Modal } from '../components/Modal'
import { attempt, useStore } from '../store'

/** S11: show a message over whatever is live. "<>" in the text is replaced by the value. */
export function AlertDialog({ onClose }: { onClose(): void }) {
  const [text, setText] = useState('')
  const [param, setParam] = useState('')
  const [saved, setSaved] = useState<{ id: string; text: string }[]>([])
  const live = useStore((s) => s.live)
  const load = () => attempt(() => call<{ id: string; text: string }[]>('alerts.list')).then((r) => r && setSaved(r))
  useEffect(() => { load() }, [])
  const needsParam = text.includes('<>')
  const final = needsParam ? text.split('<>').join(param.trim()) : text

  const show = async (close: boolean) => {
    if (needsParam && !param.trim()) return
    await attempt(() => call('live.alert', final))
    if (close) onClose()
  }

  return (
    <Modal small title="Alert" onClose={onClose}
      footer={<>
        {live?.alert && <button className="btn" onClick={() => attempt(() => call('live.alert', ''))}>Remove current alert</button>}
        <span className="grow" />
        <button className="btn" disabled={!final.trim() || (needsParam && !param.trim())} onClick={() => show(false)}>Show</button>
        <button className="btn primary" disabled={!final.trim() || (needsParam && !param.trim())} onClick={() => show(true)}>Show and close</button>
      </>}>
      <label className="field"><span>Message. Put &lt;&gt; where a name or number goes.</span>
        <input className="input" value={text} placeholder="Parent of <> please come to the children's room" onChange={(e) => setText(e.target.value)} /></label>
      {needsParam && <label className="field"><span>Value for &lt;&gt;</span><input className="input" value={param} onChange={(e) => setParam(e.target.value)} /></label>}
      {needsParam && !param.trim() && <div className="field-warn">Fill in the value before showing this alert.</div>}
      <div className="row"><span className="muted grow">Saved alerts</span>
        <button className="btn" disabled={!text.trim()} onClick={() => attempt(async () => { await call('alerts.save', text); load() })}><Save /> Save this one</button></div>
      <ul className="list">
        {saved.length === 0 && <li className="muted">None yet.</li>}
        {saved.map((a) => (
          <li key={a.id} className="list-row" tabIndex={0} onClick={() => setText(a.text)} onKeyDown={(e) => e.key === 'Enter' && setText(a.text)}>
            <span className="grow truncate">{a.text}</span>
            <button className="btn icon ghost danger" aria-label="Delete saved alert" onClick={(e) => { e.stopPropagation(); attempt(async () => { await call('alerts.delete', a.id); load() }) }}><Trash2 /></button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

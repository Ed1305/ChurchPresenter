import { useState } from 'react'
import { call } from '../api'
import { Modal } from '../components/Modal'
import { useStore } from '../store'

/** S07: a Bible's name, short name, language and copyright line. */
export function BibleEditDialog({ id, onClose }: { id: string; onClose(): void }) {
  const b = useStore((s) => s.bibles.find((x) => x.id === id))
  const [m, setM] = useState({ name: b?.name ?? '', abbreviation: b?.abbreviation ?? '', language: b?.language ?? 'other', copyright: b?.copyright ?? '' })
  const [error, setError] = useState<string | null>(null)
  if (!b) return null
  const save = async () => {
    try { await call('bibles.update', id, m); await useStore.getState().loadAll(); onClose() } catch (e) { setError((e as Error).message) }
  }
  return (
    <Modal small title="Bible details" onClose={onClose}
      footer={<>{error && <span className="field-error grow" role="alert">{error}</span>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
      <label className="field"><span>Name</span><input className="input" value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} /></label>
      <label className="field"><span>Short name</span><input className="input" value={m.abbreviation} maxLength={12} onChange={(e) => setM({ ...m, abbreviation: e.target.value })} /></label>
      <label className="field"><span>Language (decides which speech uses it)</span>
        <select className="select" value={m.language} onChange={(e) => setM({ ...m, language: e.target.value as typeof m.language })}>
          <option value="fr">French</option><option value="en">English</option><option value="other">Other</option>
        </select></label>
      <label className="field"><span>Copyright line under the verses</span><input className="input" value={m.copyright} onChange={(e) => setM({ ...m, copyright: e.target.value })} /></label>
    </Modal>
  )
}

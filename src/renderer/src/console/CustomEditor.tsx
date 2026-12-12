import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import type { CustomSlideSet } from '@shared/types'
import { call } from '../api'
import { Modal } from '../components/Modal'
import { attempt, useStore } from '../store'

/** S08: announcements, liturgy, welcome slides. */
export function CustomEditor({ id, onClose }: { id?: string; onClose(): void }) {
  const themes = useStore((s) => s.themes)
  const [c, setC] = useState<Omit<CustomSlideSet, 'id'> & { id?: string }>({ title: '', slides: [''], credits: '', themeId: null })
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (id) attempt(() => call<CustomSlideSet>('custom.get', id)).then((r) => r && setC(r)) }, [id])
  const setSlide = (i: number, text: string) => setC({ ...c, slides: c.slides.map((s, j) => (j === i ? text : s)) })
  const move = (i: number, d: -1 | 1) => { const s = [...c.slides]; const [x] = s.splice(i, 1); s.splice(i + d, 0, x); setC({ ...c, slides: s }) }

  async function save() {
    setError(null)
    try { await call('custom.save', c); onClose() } catch (e) { setError((e as Error).message) }
  }

  return (
    <Modal title={id ? 'Edit slides' : 'New slides'} onClose={onClose}
      footer={<>{error && <span className="field-error grow" role="alert">{error}</span>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
      <div className="grid2">
        <label className="field"><span>Title</span><input className="input" value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} /></label>
        <label className="field"><span>Theme</span>
          <select className="select" value={c.themeId ?? ''} onChange={(e) => setC({ ...c, themeId: e.target.value || null })}>
            <option value="">Use the service or default theme</option>
            {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>
      </div>
      {c.slides.map((s, i) => (
        <div key={i} className="col" style={{ gap: 'var(--space-2)' }}>
          <div className="row">
            <span className="chip">Slide {i + 1}</span><span className="grow" />
            <button className="btn icon ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></button>
            <button className="btn icon ghost" aria-label="Move down" disabled={i === c.slides.length - 1} onClick={() => move(i, 1)}><ArrowDown /></button>
            <button className="btn icon ghost danger" aria-label={`Delete slide ${i + 1}`} disabled={c.slides.length === 1} onClick={() => setC({ ...c, slides: c.slides.filter((_, j) => j !== i) })}><Trash2 /></button>
          </div>
          <textarea className="textarea" rows={4} aria-label={`Slide ${i + 1} text`} value={s} onChange={(e) => setSlide(i, e.target.value)} />
        </div>
      ))}
      <button className="btn" onClick={() => setC({ ...c, slides: [...c.slides, ''] })}><Plus /> Add slide</button>
      <label className="field"><span>Credits (shown in the footer)</span><input className="input" value={c.credits} onChange={(e) => setC({ ...c, credits: e.target.value })} /></label>
    </Modal>
  )
}

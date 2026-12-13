import { useState } from 'react'
import { Copy, Download, FileUp, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { DEFAULT_THEME } from '@shared/theme'
import type { Area, ThemeData } from '@shared/types'
import { call } from '../api'
import { Modal } from '../components/Modal'
import { SlideRender } from '../components/SlideRender'
import { attempt, useStore } from '../store'

const SAMPLE = { label: 'V1', text: 'Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.' }
const SAMPLE_FOOTER = ['Amazing Grace', 'John Newton', 'Public domain']
const FONTS = ['Source Sans 3', 'Segoe UI', 'Arial', 'Calibri', 'Cambria', 'Candara', 'Corbel', 'Georgia', 'Times New Roman', 'Trebuchet MS', 'Verdana', 'Tahoma', 'Bahnschrift', 'Franklin Gothic Medium', 'Palatino Linotype', 'Century Gothic', 'Gill Sans MT', 'Impact']

/** S01i: theme manager. */
export function ThemesDialog({ onClose }: { onClose(): void }) {
  const { themes, settings, updateSettings, loadAll } = useStore()
  const [editing, setEditing] = useState<{ id?: string; name: string; data: ThemeData } | null>(null)
  if (editing) return <ThemeEditor initial={editing} onClose={() => setEditing(null)} />
  const reload = () => loadAll()
  return (
    <Modal wide title="Themes" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <div className="row">
        <span className="muted grow">The default theme is used unless a song, slide set, service or item picks another (see Settings ▸ Which theme wins).</span>
        <button className="btn" onClick={() => attempt(async () => { const t = await call('themes.importFile'); if (t) await reload() })}><FileUp /> Import</button>
        <button className="btn primary" onClick={() => setEditing({ name: '', data: structuredClone(DEFAULT_THEME) })}><Plus /> New theme</button>
      </div>
      <div className="theme-grid">
        {themes.map((t) => {
          const isDefault = settings?.globalThemeId === t.id
          return (
            <article key={t.id} className="theme-card" aria-label={t.name}>
              <SlideRender slide={SAMPLE} footer={SAMPLE_FOOTER} theme={t.data} outline />
              <div className="row">
                <span className="row-title truncate grow" title={t.name}>{t.name}</span>
                {isDefault && <span className="chip live">Default</span>}
              </div>
              <div className="row">
                <button className="btn icon" aria-label={`Edit ${t.name}`} title="Edit" onClick={() => setEditing({ id: t.id, name: t.name, data: structuredClone(t.data) })}><Pencil /></button>
                <button className="btn icon" aria-label={`Duplicate ${t.name}`} title="Duplicate" onClick={() => setEditing({ name: `${t.name} (copy)`, data: structuredClone(t.data) })}><Copy /></button>
                <button className="btn icon" aria-label={`Make ${t.name} the default`} title="Make default" disabled={isDefault} onClick={() => attempt(() => updateSettings({ globalThemeId: t.id }))}><Star /></button>
                <button className="btn icon" aria-label={`Export ${t.name}`} title="Save as a file" onClick={() => attempt(() => call('themes.exportFile', t.id))}><Download /></button>
                <span className="grow" />
                <button className="btn icon danger" aria-label={`Delete ${t.name}`} title={isDefault ? 'Pick another default before deleting this one' : 'Delete'} disabled={isDefault}
                  onClick={() => confirm(`Delete the theme "${t.name}"? Songs and items using it fall back to the default.`) && attempt(async () => { await call('themes.delete', t.id); await reload() })}><Trash2 /></button>
              </div>
            </article>
          )
        })}
      </div>
    </Modal>
  )
}

/** S09: theme editor with a live preview. */
function ThemeEditor({ initial, onClose }: { initial: { id?: string; name: string; data: ThemeData }; onClose(): void }) {
  const [name, setName] = useState(initial.name)
  const [d, setD] = useState<ThemeData>(initial.data)
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Partial<ThemeData>) => setD((x) => ({ ...x, ...patch }))
  const main = (patch: Partial<ThemeData['main']>) => set({ main: { ...d.main, ...patch } })
  const footer = (patch: Partial<ThemeData['footer']>) => set({ footer: { ...d.footer, ...patch } })
  const bg = d.background

  const pickMedia = async (kind: 'image' | 'video') => {
    const path = await attempt(() => call<string | null>('media.pickBackground', kind))
    if (path) set({ background: { type: kind, path, fill: 'fill' in bg ? bg.fill : '#000000' } })
  }
  const setBgType = (type: ThemeData['background']['type']) => {
    if (type === 'solid') set({ background: { type, color: bg.type === 'solid' ? bg.color : '#000000' } })
    else if (type === 'gradient') set({ background: { type, from: '#0b1d3a', to: '#000000', direction: 'vertical' } })
    else pickMedia(type)
  }

  async function save() {
    setError(null)
    try {
      await call('themes.save', { id: initial.id, name, data: d })
      await useStore.getState().loadAll()
      useStore.getState().toast(`Saved theme “${name.trim()}”`, 'success')
      onClose()
    } catch (e) { setError((e as Error).message) }
  }

  return (
    <Modal wide title={initial.id ? `Edit theme` : 'New theme'} onClose={onClose}
      footer={<>{error && <span className="field-error grow" role="alert">{error}</span>}<button className="btn" onClick={onClose}>Back</button><button className="btn primary" onClick={save}>Save theme</button></>}>
      <div className="theme-editor">
        <div className="col">
          <label className="field"><span>Name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>

          <fieldset className="fieldset"><legend>Background</legend>
            <div className="row">
              <select className="select" aria-label="Background type" value={bg.type} onChange={(e) => setBgType(e.target.value as ThemeData['background']['type'])}>
                <option value="solid">Solid colour</option><option value="gradient">Gradient</option><option value="image">Picture</option><option value="video">Video</option>
              </select>
              {bg.type === 'solid' && <input type="color" aria-label="Background colour" value={bg.color} onChange={(e) => set({ background: { ...bg, color: e.target.value } })} />}
              {bg.type === 'gradient' && (<>
                <input type="color" aria-label="Gradient start" value={bg.from} onChange={(e) => set({ background: { ...bg, from: e.target.value } })} />
                <input type="color" aria-label="Gradient end" value={bg.to} onChange={(e) => set({ background: { ...bg, to: e.target.value } })} />
                <select className="select" aria-label="Gradient direction" value={bg.direction} onChange={(e) => set({ background: { ...bg, direction: e.target.value as typeof bg.direction } })}>
                  <option value="vertical">Top to bottom</option><option value="horizontal">Left to right</option><option value="diagonal">Diagonal</option><option value="radial">From the centre</option>
                </select></>)}
              {(bg.type === 'image' || bg.type === 'video') && (<>
                <button className="btn" onClick={() => pickMedia(bg.type as 'image' | 'video')}>Change…</button>
                <span className="truncate muted grow" title={bg.path}>{bg.path.split(/[\\/]/).pop()}</span>
                <input type="color" aria-label="Border colour" title="Colour around the picture" value={bg.fill} onChange={(e) => set({ background: { ...bg, fill: e.target.value } })} /></>)}
            </div>
          </fieldset>

          <fieldset className="fieldset"><legend>Words</legend>
            <div className="row">
              <input className="input grow" list="cp-fonts" aria-label="Font" value={d.main.family} onChange={(e) => main({ family: e.target.value })} />
              <input className="input num-input" type="number" min={20} max={200} aria-label="Size" title="Largest size; long text shrinks to fit" value={d.main.size} onChange={(e) => main({ size: Number(e.target.value) || 72 })} />
              <input type="color" aria-label="Text colour" value={d.main.color} onChange={(e) => main({ color: e.target.value })} />
            </div>
            <div className="row">
              <label className="row"><input type="checkbox" checked={d.main.bold} onChange={(e) => main({ bold: e.target.checked })} /> Bold</label>
              <label className="row"><input type="checkbox" checked={d.main.italic} onChange={(e) => main({ italic: e.target.checked })} /> Italic</label>
              <label className="row grow"><span className="muted">Line gap</span><input className="input num-input" type="number" min={0} max={80} value={d.main.lineSpacing} onChange={(e) => main({ lineSpacing: Number(e.target.value) || 0 })} /></label>
            </div>
            <div className="row">
              <label className="row"><input type="checkbox" checked={d.main.outline.on} onChange={(e) => main({ outline: { ...d.main.outline, on: e.target.checked } })} /> Outline</label>
              <input type="color" aria-label="Outline colour" value={d.main.outline.color} disabled={!d.main.outline.on} onChange={(e) => main({ outline: { ...d.main.outline, color: e.target.value } })} />
              <input className="input num-input" type="number" min={1} max={12} aria-label="Outline size" value={d.main.outline.size} disabled={!d.main.outline.on} onChange={(e) => main({ outline: { ...d.main.outline, size: Number(e.target.value) || 1 } })} />
              <label className="row"><input type="checkbox" checked={d.main.shadow.on} onChange={(e) => main({ shadow: { ...d.main.shadow, on: e.target.checked } })} /> Shadow</label>
              <input type="color" aria-label="Shadow colour" value={d.main.shadow.color} disabled={!d.main.shadow.on} onChange={(e) => main({ shadow: { ...d.main.shadow, color: e.target.value } })} />
              <input className="input num-input" type="number" min={1} max={20} aria-label="Shadow size" value={d.main.shadow.size} disabled={!d.main.shadow.on} onChange={(e) => main({ shadow: { ...d.main.shadow, size: Number(e.target.value) || 1 } })} />
            </div>
            <div className="row">
              <select className="select grow" aria-label="Horizontal alignment" value={d.alignH} onChange={(e) => set({ alignH: e.target.value as ThemeData['alignH'] })}>
                <option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option><option value="justify">Justified</option>
              </select>
              <select className="select grow" aria-label="Vertical alignment" value={d.alignV} onChange={(e) => set({ alignV: e.target.value as ThemeData['alignV'] })}>
                <option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option>
              </select>
              <label className="row"><input type="checkbox" checked={d.transitions} onChange={(e) => set({ transitions: e.target.checked })} /> Fade</label>
            </div>
          </fieldset>

          <fieldset className="fieldset"><legend>Footer (title, authors, copyright)</legend>
            <div className="row">
              <input className="input grow" list="cp-fonts" aria-label="Footer font" value={d.footer.family} onChange={(e) => footer({ family: e.target.value })} />
              <input className="input num-input" type="number" min={10} max={80} aria-label="Footer size" value={d.footer.size} onChange={(e) => footer({ size: Number(e.target.value) || 28 })} />
              <input type="color" aria-label="Footer colour" value={d.footer.color} onChange={(e) => footer({ color: e.target.value })} />
            </div>
          </fieldset>

          <fieldset className="fieldset"><legend>Position on screen (% of the screen)</legend>
            <AreaFields label="Words" area={d.mainArea} onChange={(mainArea) => set({ mainArea })} />
            <AreaFields label="Footer" area={d.footerArea} onChange={(footerArea) => set({ footerArea })} />
          </fieldset>
          <datalist id="cp-fonts">{FONTS.map((f) => <option key={f} value={f} />)}</datalist>
        </div>
        <div className="col theme-preview">
          <span className="muted">Preview</span>
          <SlideRender slide={SAMPLE} footer={SAMPLE_FOOTER} theme={d} outline />
          <SlideRender slide={{ label: 'John 3:16', text: '{su}16{/su} For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.' }} footer={['John 3:16 (KJV)']} theme={d} outline />
        </div>
      </div>
    </Modal>
  )
}

function AreaFields({ label, area, onChange }: { label: string; area: Area; onChange(a: Area): void }) {
  const num = (k: keyof Omit<Area, 'auto'>) => (
    <input className="input num-input" type="number" min={0} max={100} aria-label={`${label} ${k}`} title={{ x: 'From the left', y: 'From the top', w: 'Width', h: 'Height' }[k]}
      value={area[k]} disabled={area.auto} onChange={(e) => onChange({ ...area, [k]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
  )
  return (
    <div className="row">
      <span className="muted url-label">{label}</span>
      <label className="row"><input type="checkbox" checked={area.auto} onChange={(e) => onChange({ ...area, auto: e.target.checked })} /> Standard</label>
      {num('x')}{num('y')}{num('w')}{num('h')}
    </div>
  )
}


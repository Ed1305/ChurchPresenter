import { useState } from 'react'
import { FileUp } from 'lucide-react'
import type { BibleInfo } from '@shared/types'
import { call } from '../api'
import { Modal } from '../components/Modal'
import { useStore } from '../store'

type Format = 'osis' | 'zefania' | 'opensong' | 'beblia' | 'csv' | 'bundle' | 'openlp'
const FORMATS: { id: Format; label: string; hint: string }[] = [
  { id: 'openlp', label: 'OpenLP Bible (.sqlite)', hint: 'A Bible already in OpenLP. OpenLP keeps them in %APPDATA%\\openlp\\data\\bibles (the picker opens there).' },
  { id: 'osis', label: 'OSIS (.xml)', hint: 'The most common format. Sword modules can be converted with mod2osis.' },
  { id: 'zefania', label: 'Zefania (.xml)', hint: 'Unzip the download first, then pick the .xml file.' },
  { id: 'opensong', label: 'OpenSong', hint: 'Files from the OpenSong Bibles folder (they often have no extension).' },
  { id: 'beblia', label: 'Beblia XML (.xml)', hint: 'XML Bibles from beblia.com / the Holy-Bible-XML-Format collection.' },
  { id: 'csv', label: 'CSV (two files)', hint: 'Select the books file and the verses file together (Ctrl+click).' },
  { id: 'bundle', label: 'ChurchPresenter (.json.gz)', hint: 'A Bible exported from another ChurchPresenter.' }
]

interface Inspect { name: string; abbreviation: string; language: 'en' | 'fr' | 'other'; copyright: string; books: number; verses: number; warnings: string[] }

/** S06: add a Bible from a file. */
export function BibleImportDialog({ onClose }: { onClose(): void }) {
  const [format, setFormat] = useState<Format>('osis')
  const [paths, setPaths] = useState<string[]>([])
  const [info, setInfo] = useState<Inspect | null>(null)
  const [meta, setMeta] = useState({ name: '', abbreviation: '', language: 'fr' as Inspect['language'], copyright: '' })
  const [useFor, setUseFor] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function pick() {
    setError(null)
    const p = await call<string[]>('bibles.pickFiles', format).catch(() => [] as string[])
    if (!p.length) return
    setPaths(p)
    setBusy('Reading the file…')
    try {
      const r = await call<Inspect>('bibles.inspect', format, p)
      setInfo(r)
      setMeta({ name: r.name === 'Imported Bible' ? '' : r.name, abbreviation: r.abbreviation === 'BIB' ? '' : r.abbreviation, language: r.language === 'other' ? meta.language : r.language, copyright: r.copyright })
    } catch (e) { setError((e as Error).message); setInfo(null) } finally { setBusy(null) }
  }

  async function run() {
    setError(null)
    setBusy('Installing… this takes a few seconds for a whole Bible.')
    try {
      const b = await call<BibleInfo>('bibles.import', format, paths, { ...meta, useForLanguage: useFor && meta.language !== 'other' })
      await useStore.getState().loadAll()
      useStore.getState().toast(`${b.name} is installed`, 'success')
      onClose()
    } catch (e) { setError((e as Error).message) } finally { setBusy(null) }
  }

  const hint = FORMATS.find((f) => f.id === format)!.hint
  return (
    <Modal small title="Add a Bible" onClose={onClose}
      footer={<>{error && <span className="field-error grow" role="alert">{error}</span>}
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!info || !!busy || !meta.name.trim() || !meta.abbreviation.trim()} onClick={run}>Install</button></>}>
      <label className="field"><span>File type</span>
        <select className="select" value={format} onChange={(e) => { setFormat(e.target.value as Format); setPaths([]); setInfo(null) }}>
          {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select></label>
      <span className="muted">{hint}</span>
      <div className="row">
        <button className="btn" onClick={pick} disabled={!!busy}><FileUp /> Choose file{format === 'csv' ? 's' : ''}…</button>
        <span className="truncate muted grow" title={paths.join('\n')}>{paths.map((p) => p.split(/[\\/]/).pop()).join(', ')}</span>
      </div>
      {busy && <div role="status" className="muted">{busy}</div>}
      {info && (
        <>
          <div className="badge ok">{info.books} books · {info.verses.toLocaleString()} verses found</div>
          {info.warnings.map((w) => <div key={w} className="field-warn">{w}</div>)}
          <div className="grid2">
            <label className="field"><span>Name</span><input className="input" value={meta.name} placeholder="Louis Segond 1910" onChange={(e) => setMeta({ ...meta, name: e.target.value })} /></label>
            <label className="field"><span>Short name</span><input className="input" value={meta.abbreviation} placeholder="LSG" maxLength={12} onChange={(e) => setMeta({ ...meta, abbreviation: e.target.value })} /></label>
            <label className="field"><span>Language</span>
              <select className="select" value={meta.language} onChange={(e) => setMeta({ ...meta, language: e.target.value as Inspect['language'] })}>
                <option value="fr">French</option><option value="en">English</option><option value="other">Other</option>
              </select></label>
            <label className="field"><span>Copyright (shown under the verses)</span><input className="input" value={meta.copyright} onChange={(e) => setMeta({ ...meta, copyright: e.target.value })} /></label>
          </div>
          {meta.language !== 'other' && (
            <label className="row"><input type="checkbox" checked={useFor} onChange={(e) => setUseFor(e.target.checked)} /> Use it for {meta.language === 'en' ? 'English' : 'French'} verses everywhere (the {meta.language === 'en' ? 'English' : 'French'} line, the Library and verse detection)</label>
          )}
          <span className="muted">Only install translations your church may use. Many modern translations need a licence to project.</span>
        </>
      )}
    </Modal>
  )
}

import { useEffect, useState } from 'react'
import { BellRing, MonitorOff, MonitorPlay, Mic, Palette, Presentation, Radio, Settings2 } from 'lucide-react'
import type { DisplayInfo, LiveState, Settings } from '@shared/types'
import { call, on } from '../api'
import { attempt, useStore } from '../store'
import { Library } from './Library'
import { Controller } from './Controller'
import { ServicePanel } from './ServicePanel'
import { SongEditor } from './SongEditor'
import { CustomEditor } from './CustomEditor'
import { AlertDialog } from './AlertDialog'
import { SettingsDialog } from './SettingsDialog'
import { ServicesDialog } from './ServicesDialog'
import { NoteDialog } from './NoteDialog'
import { BibleImportDialog } from './BibleImportDialog'
import { ThemesDialog } from './Themes'
import { MaintenanceDialog } from './MaintenanceDialog'
import { PrintDialog } from './PrintDialog'
import { WelcomeDialog } from './WelcomeDialog'
import { BibleEditDialog } from './BibleEditDialog'
import { detectEngine } from '../detect/engine'
import { Splitter } from './Splitter'

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))

const DEFAULT_LAYOUT = { library: 320, service: 340, split: 0.5 }
function useLayout() {
  const [l, setL] = useState(() => {
    try { return { ...DEFAULT_LAYOUT, ...JSON.parse(localStorage.getItem('cp-layout') ?? '{}') } } catch { return DEFAULT_LAYOUT }
  })
  const save = (n: typeof l) => { setL(n); try { localStorage.setItem('cp-layout', JSON.stringify(n)) } catch { /* storage unavailable */ } }
  return [l, save] as const
}

export function Console() {
  const [layout, setLayout] = useLayout()
  const { settings, live, modal, toasts, loadAll, setModal } = useStore()
  const [displays, setDisplays] = useState<DisplayInfo[]>([])
  const listening = detectEngine.useStatus().state === 'listening'

  useEffect(() => {
    loadAll().then(() => { if (!useStore.getState().settings?.firstRunDone) setModal({ kind: 'welcome' }) }).catch((e) => useStore.getState().toast(e.message, 'error'))
    call<DisplayInfo[]>('display.list').then(setDisplays).catch(() => {})
    const offs = [
      on('live:state', (s: LiveState) => useStore.setState((st) => (!st.live || s.rev >= st.live.rev ? { live: s } : {}))),
      on('settings:changed', (s: Settings) => useStore.setState({ settings: s })),
      on('displays:changed', setDisplays),
      on('service:add', (item) => { useStore.getState().addItem(item); useStore.getState().toast(`Added from the phone: ${item.title}`) }),
      on('obs:status', (r: { ok: boolean; scene: string; switched?: boolean; error?: string }) => {
        if (!r.ok) useStore.getState().toast(`OBS didn't switch: ${r.error}`, 'error')
        else if (r.switched) useStore.getState().toast(`OBS: “${r.scene}” is on air`, 'success')
      })
    ]
    return () => offs.forEach((f) => f())
  }, [loadAll, setModal])

  // keyboard control for the live screen (OpenLP-style keys), ignored while typing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); attempt(() => useStore.getState().saveService()); return }
      if (isTyping(e.target) || useStore.getState().modal || e.ctrlKey || e.altKey || e.metaKey) return
      const map: Record<string, () => Promise<unknown>> = {
        ArrowDown: () => call('live.next'), PageDown: () => call('live.next'), ' ': () => call('live.next'),
        ArrowUp: () => call('live.prev'), PageUp: () => call('live.prev'),
        ArrowRight: () => call('live.stepItem', 1), ArrowLeft: () => call('live.stepItem', -1),
        b: () => call('live.blank', 'black'), t: () => call('live.blank', 'theme'), Escape: () => call('live.blank', 'none')
      }
      // L approves the detected verse that is waiting (Listen panel) and puts it on the projector
      if (e.key.toLowerCase() === 'l' && !e.shiftKey && detectEngine.awaiting()) { e.preventDefault(); attempt(() => detectEngine.approve()); return }
      const fn = map[e.key]
      if (fn) { e.preventDefault(); attempt(fn) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // warn before closing with an unsaved service
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (useStore.getState().service.dirty) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [])

  const outputScreen = settings?.displayId ?? displays.find((d) => !d.primary)?.id ?? displays[0]?.id

  return (
    <div className="console">
      <header className="topbar">
        <div className="brand">ChurchPresenter</div>
        <label className="row" style={{ gap: 'var(--space-3)' }}>
          <span className="muted">Output screen</span>
          <select className="select" value={outputScreen ?? ''} aria-label="Output screen"
            onChange={(e) => attempt(async () => { await useStore.getState().updateSettings({ displayId: Number(e.target.value) }); if (live?.displayOpen) await call('display.open', Number(e.target.value)) })}>
            {displays.map((d) => <option key={d.id} value={d.id}>{d.label} ({d.width}×{d.height}){d.primary ? ' · main' : ''}</option>)}
          </select>
        </label>
        {live?.displayOpen
          ? <button className="btn" onClick={() => attempt(() => call('display.close'))}><MonitorOff /> Close output</button>
          : <button className="btn primary" onClick={() => attempt(() => call('display.open', outputScreen ?? null))}><MonitorPlay /> Show output</button>}
        <button className="btn" onClick={() => attempt(() => call('stage.open'))} title="Open the stage view in a window"><Presentation /> Stage view</button>
        <div className="grow" />
        {listening && <span className="badge listening" role="status"><Mic /> Listening</span>}
        {live?.blank && live.blank !== 'none' && <span className="badge live" role="status">Screen blanked</span>}
        {displays.length === 1 && <span className="badge" title="Only one screen is connected; output opens in a window">One screen</span>}
        <button className="btn" onClick={() => setModal({ kind: 'settings', id: 'network' })} title="OBS, stage tablets and phone remote"><Radio /> OBS & devices</button>
        <button className="btn" onClick={() => setModal({ kind: 'theme' })}><Palette /> Themes</button>
        <button className="btn" onClick={() => setModal({ kind: 'alert' })}><BellRing /> Alert</button>
        <button className="btn icon" aria-label="Settings" title="Settings" onClick={() => setModal({ kind: 'settings' })}><Settings2 /></button>
      </header>
      <main className="workspace" style={{ gridTemplateColumns: `${layout.library}px var(--splitter-w) ${layout.split}fr var(--splitter-w) ${1 - layout.split}fr var(--splitter-w) ${layout.service}px` }}>
        <Library />
        <Splitter label="Resize library" onReset={() => setLayout({ ...layout, library: DEFAULT_LAYOUT.library })}
          onMove={(dx) => setLayout({ ...layout, library: Math.max(240, Math.min(640, layout.library + dx)) })} />
        <Controller which="preview" />
        <Splitter label="Resize preview and live" onReset={() => setLayout({ ...layout, split: DEFAULT_LAYOUT.split })}
          onMove={(dx) => setLayout({ ...layout, split: Math.max(0.25, Math.min(0.75, layout.split + dx / Math.max(400, window.innerWidth - layout.library - layout.service))) })} />
        <Controller which="live" />
        <Splitter label="Resize service" onReset={() => setLayout({ ...layout, service: DEFAULT_LAYOUT.service })}
          onMove={(dx) => setLayout({ ...layout, service: Math.max(260, Math.min(640, layout.service - dx)) })} />
        <ServicePanel />
      </main>
      {modal?.kind === 'song' && <SongEditor id={modal.id} onClose={() => setModal(null)} />}
      {modal?.kind === 'custom' && <CustomEditor id={modal.id} onClose={() => setModal(null)} />}
      {modal?.kind === 'alert' && <AlertDialog onClose={() => setModal(null)} />}
      {modal?.kind === 'settings' && <SettingsDialog onClose={() => setModal(null)} />}
      {modal?.kind === 'services' && <ServicesDialog onClose={() => setModal(null)} />}
      {modal?.kind === 'print' && <PrintDialog onClose={() => setModal(null)} />}
      {modal?.kind === 'welcome' && <WelcomeDialog onClose={() => setModal(null)} />}
      {modal?.kind === 'bible-edit' && modal.id && <BibleEditDialog id={modal.id} onClose={() => setModal(null)} />}
      {modal?.kind === 'maint' && <MaintenanceDialog onClose={() => setModal(null)} />}
      {modal?.kind === 'theme' && <ThemesDialog onClose={() => setModal(null)} />}
      {modal?.kind === 'bible-import' && <BibleImportDialog onClose={() => setModal(null)} />}
      {modal?.kind === 'note' && modal.id && <NoteDialog id={modal.id} onClose={() => setModal(null)} />}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'}>{t.text}</div>)}
      </div>
    </div>
  )
}

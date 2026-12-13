import { useState, type ReactNode } from 'react'
import { Ear, Eye, History, Mic, MicOff, Play, Plus, Settings2, X } from 'lucide-react'
import type { DetectMode } from '@shared/types'
import { awaitingApproval, confidenceLevel, DETECT_MODES, normalizeDetectMode } from '@shared/verse-detect/approval'
import { detectEngine } from '../detect/engine'
import { attempt, useStore, type DetectionCard } from '../store'
import { DetectHistory } from './DetectHistory'

const MODE_LABEL: Record<DetectMode, string> = {
  suggest: 'Suggest only',
  'auto-preview': 'Put in preview'
}

const timeOf = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

/** S27: listen to the preacher and surface the verses they mention (English or French). */
export function DetectPanel() {
  const st = detectEngine.useStatus()
  const { settings, detections, updateSettings, setModal, clearDetections } = useStore()
  const [typed, setTyped] = useState('')
  const [view, setView] = useState<'now' | 'history'>('now')
  if (!settings) return null
  const d = settings.detect
  const on = st.state !== 'off' && st.state !== 'error'
  const bars = 6

  return (
    <>
      <div className="toolbar">
        {on
          ? <button className="btn live" onClick={() => detectEngine.stop()}><MicOff /> Stop listening</button>
          : <button className="btn primary" onClick={() => detectEngine.start()}><Mic /> Start listening</button>}
        <div className="meter" aria-hidden>
          {Array.from({ length: bars }, (_, i) => <i key={i} className={st.level * bars > i ? 'on' : ''} style={{ height: `${4 + i * 2}px` }} />)}
        </div>
        <span className="grow" />
        <button className="btn icon" aria-label="Listening settings" title="Listening settings" onClick={() => setModal({ kind: 'settings', id: 'listening' })}><Settings2 /></button>
      </div>
      <div className="toolbar">
        <label className="row grow" style={{ gap: 'var(--space-2)' }}>
          <span className="muted">Language</span>
          <select className="select grow" value={d.language} disabled={on} onChange={(e) => attempt(() => updateSettings({ detect: { ...d, language: e.target.value as typeof d.language } }))}>
            <option value="auto">English + French</option>
            <option value="en">English</option>
            <option value="fr">Français</option>
          </select>
        </label>
      </div>
      <div className="toolbar">
        <label className="row grow" style={{ gap: 'var(--space-2)' }}>
          <span className="muted">When found</span>
          <select className="select grow" value={normalizeDetectMode(d.mode)} onChange={(e) => attempt(() => updateSettings({ detect: { ...d, mode: e.target.value as DetectMode } }))}>
            {DETECT_MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
          </select>
        </label>
      </div>
      <div className="tabs" role="tablist" aria-label="Detections">
        <button className="tab" role="tab" aria-selected={view === 'now'} onClick={() => setView('now')}><Ear /> Heard now</button>
        <button className="tab" role="tab" aria-selected={view === 'history'} onClick={() => setView('history')}><History /> History</button>
      </div>
      {view === 'history' ? <DetectHistory /> : <NowView detections={detections} on={on} typed={typed} setTyped={setTyped} clearDetections={clearDetections} transcript={<Transcript st={st} model={d.model} />} />}
    </>
  )
}

function Transcript({ st, model }: { st: ReturnType<typeof detectEngine.useStatus>; model: 'base' | 'small' }) {
  return (
    <div role="status" aria-live="polite">
      {st.state === 'starting' && <div className="transcript">Opening the microphone…</div>}
      {st.state === 'loading-model' && (
        <div className="transcript col" style={{ gap: 'var(--space-3)' }}>
          <span>Loading the speech model{st.progress ? ` (${st.progress}%)` : ''}. The first time this downloads about {model === 'small' ? '250' : '80'} MB; after that it works offline.</span>
          <div className="progress"><div style={{ width: `${st.progress ?? 0}%` }} /></div>
        </div>
      )}
      {st.state === 'error' && <div className="transcript field-error">{st.message}</div>}
      {(st.state === 'listening' || st.state === 'loading-model') && st.quiet && (
        <div className="transcript field-warn">No sound is reaching ChurchPresenter from the microphone. Check that the right microphone is picked in Listening settings, that it isn't muted, and that Windows allows desktop apps to use it.</div>
      )}
      {st.state === 'listening' && (
        <div className="transcript">{st.transcript ? <span style={{ whiteSpace: 'pre-line' }}>“{st.transcript}”</span> : <span className="interim">Listening{st.device ? ` (${st.device === 'cloud' ? 'cloud' : st.device === 'webgpu' ? 'graphics card' : 'processor'})` : ''}. References like “John chapter 3 verse 16” or “Jean trois seize” appear below.</span>}</div>
      )}
    </div>
  )
}

interface NowProps {
  detections: DetectionCard[]
  on: boolean
  typed: string
  setTyped(v: string): void
  clearDetections(): void
  transcript: ReactNode
}

function NowView({ detections, on, typed, setTyped, clearDetections, transcript }: NowProps) {
  const waiting = awaitingApproval(detections)
  const rest = waiting ? detections.filter((c) => c.id !== waiting.id) : detections
  return (
    <>
      {transcript}
      {waiting && <ApprovalBox card={waiting} />}
      <div className="toolbar">
        <input className="input grow" placeholder="Type what was said to test, e.g. Romains huit vingt-huit" aria-label="Test phrase" value={typed}
          onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && typed.trim()) { detectEngine.simulate(typed); setTyped('') } }} />
        {detections.length > 0 && <button className="btn ghost" onClick={clearDetections}>Clear</button>}
      </div>
      <div className="pane-body">
        {detections.length === 0 && (
          <div className="empty"><Ear /><span>{on ? 'No verses heard yet.' : 'Start listening during the sermon. Verses the preacher mentions will show up here, and wait for you before they go on screen.'}</span></div>
        )}
        {rest.map((c) => {
          const done = c.status === 'dismissed'
          return (
            <article key={c.id} className={`detect-card${done ? ' done' : ''}`} aria-label={c.label}>
              <div className="row">
                <span className="detect-ref grow">{c.label}</span>
                <span className="chip" title="How sure the match is">{Math.round(c.confidence * 100)}%</span>
                <span className="chip">{c.language.toUpperCase()}</span>
                {c.status !== 'new' && c.status !== 'dismissed' && <span className={`chip${c.status === 'live' ? ' live' : ''}`}>{c.status === 'previewed' ? 'In preview' : c.status === 'live' ? 'Live' : 'Added'}</span>}
              </div>
              <div className="detect-text">{c.text}</div>
              <div className="row-sub truncate" title={c.spokenText}>Heard: “{c.phrase}” · {timeOf(c.at)}</div>
              {!done && (
                <div className="row">
                  <button className="btn" onClick={() => attempt(() => detectEngine.act(c, 'preview'))}><Eye /> Preview</button>
                  <button className="btn live" onClick={() => attempt(() => detectEngine.act(c, 'live'))}><Play /> Live</button>
                  <button className="btn icon" aria-label={`Add ${c.label} to service`} title="Add to service" onClick={() => attempt(() => detectEngine.act(c, 'add'))}><Plus /></button>
                  <span className="grow" />
                  <button className="btn icon ghost" aria-label={`Dismiss ${c.label}`} title="Dismiss" onClick={() => detectEngine.dismiss(c)}><X /></button>
                </div>
              )}
            </article>
          )
        })}
      </div>
    </>
  )
}

/** The newest detected verse, held until the operator approves it (button or L) or dismisses it. */
function ApprovalBox({ card }: { card: DetectionCard }) {
  const pct = Math.round(card.confidence * 100)
  const level = confidenceLevel(card.confidence)
  return (
    <section className={`approve-box ${level}`} aria-label={`Waiting for your OK: ${card.label}`}>
      <div className="row">
        <span className="approve-title grow">Waiting for your OK</span>
        <span className={`chip conf-${level}`} title="How sure the match is">{pct}% sure</span>
        <span className="chip">{card.language.toUpperCase()}</span>
        {card.status === 'previewed' && <span className="chip">In preview</span>}
      </div>
      <div className="detect-ref">{card.label}</div>
      <div className="detect-text">{card.text}</div>
      {level === 'check' && <div className="field-warn">Check this one before you show it: the match is not certain.</div>}
      <div className="row-sub truncate" title={card.spokenText}>Heard: “{card.phrase}” · {timeOf(card.at)}</div>
      <div className="row">
        <button className="btn live" onClick={() => attempt(() => detectEngine.act(card, 'live'))} title="Shortcut: L"><Play /> Show on screen <kbd>L</kbd></button>
        {card.status !== 'previewed' && <button className="btn" onClick={() => attempt(() => detectEngine.act(card, 'preview'))}><Eye /> Preview</button>}
        <button className="btn icon" aria-label={`Add ${card.label} to service`} title="Add to service" onClick={() => attempt(() => detectEngine.act(card, 'add'))}><Plus /></button>
        <span className="grow" />
        <button className="btn ghost" onClick={() => detectEngine.dismiss(card)}><X /> Not this one</button>
      </div>
    </section>
  )
}

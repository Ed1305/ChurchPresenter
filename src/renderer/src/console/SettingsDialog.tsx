import { useEffect, useState } from 'react'
import type { Settings } from '@shared/types'
import { call } from '../api'
import { Modal } from '../components/Modal'
import { attempt, useStore } from '../store'
import { detectEngine } from '../detect/engine'

type Tab = 'general' | 'listening' | 'alerts'

/** S12 + S28 settings. Changes save immediately. */
export function SettingsDialog({ onClose }: { onClose(): void }) {
  const { settings, themes, bibles, updateSettings, modal } = useStore()
  const [tab, setTab] = useState<Tab>(modal?.id === 'listening' ? 'listening' : 'general')
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  const [key, setKey] = useState('')
  useEffect(() => {
    navigator.mediaDevices?.enumerateDevices().then((d) => setMics(d.filter((x) => x.kind === 'audioinput'))).catch(() => {})
  }, [])
  if (!settings) return null
  const s = settings
  const save = (patch: Partial<Settings>) => attempt(() => updateSettings(patch))
  const det = (patch: Partial<Settings['detect']>) => save({ detect: { ...s.detect, ...patch } })
  const listening = detectEngine.getStatus().state !== 'off'

  return (
    <Modal title="Settings" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <div className="tabs" role="tablist" style={{ margin: 'calc(var(--space-6) * -1) calc(var(--space-6) * -1) 0' }}>
        {(['general', 'listening', 'alerts'] as Tab[]).map((t) => (
          <button key={t} className="tab" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t === 'general' ? 'General' : t === 'listening' ? 'Listening (verse detection)' : 'Alerts'}</button>
        ))}
      </div>

      {tab === 'general' && (
        <>
          <div className="grid2">
            <label className="field"><span>Default theme</span>
              <select className="select" value={s.globalThemeId ?? ''} onChange={(e) => save({ globalThemeId: e.target.value })}>
                {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select></label>
            <label className="field"><span>Which theme wins</span>
              <select className="select" value={s.themeLevel} onChange={(e) => save({ themeLevel: e.target.value as Settings['themeLevel'] })}>
                <option value="song">The song's own theme, then the service theme</option>
                <option value="service">The service theme, then the song's theme</option>
                <option value="global">Always the default theme</option>
              </select></label>
            <label className="field"><span>At the last slide, Down arrow…</span>
              <select className="select" value={s.wrap} onChange={(e) => save({ wrap: e.target.value as Settings['wrap'] })}>
                <option value="stop">stays on the last slide</option>
                <option value="wrap">goes back to the first slide</option>
                <option value="next-item">goes to the next service item</option>
              </select></label>
            <label className="field"><span>Church CCLI licence number (shown in song footers)</span>
              <input className="input" defaultValue={s.ccliLicence} onBlur={(e) => save({ ccliLicence: e.target.value.trim() })} /></label>
          </div>
          <label className="row"><input type="checkbox" checked={s.unblankOnGoLive} onChange={(e) => save({ unblankOnGoLive: e.target.checked })} /> Un-blank the screen when a new item goes live</label>
          <label className="row"><input type="checkbox" checked={s.showVerseNumbers} onChange={(e) => save({ showVerseNumbers: e.target.checked })} /> Show verse numbers on Bible slides</label>
        </>
      )}

      {tab === 'listening' && (
        <>
          {listening && <div className="field-warn">Stop listening to change the engine, model or microphone.</div>}
          <div className="grid2">
            <label className="field"><span>Speech engine</span>
              <select className="select" disabled={listening} value={s.detect.engine} onChange={(e) => det({ engine: e.target.value as Settings['detect']['engine'] })}>
                <option value="local">On this computer (offline, free)</option>
                <option value="cloud">Deepgram cloud (needs internet and a key)</option>
              </select></label>
            {s.detect.engine === 'local' ? (
              <label className="field"><span>Model</span>
                <select className="select" disabled={listening} value={s.detect.model} onChange={(e) => det({ model: e.target.value as 'base' | 'small' })}>
                  <option value="base">Standard (faster, ~80 MB)</option>
                  <option value="small">Accurate (slower, ~250 MB)</option>
                </select></label>
            ) : (
              <label className="field"><span>Deepgram API key {s.detect.deepgramKeySet ? '(saved)' : ''}</span>
                <div className="row"><input className="input grow" type="password" value={key} placeholder={s.detect.deepgramKeySet ? '••••••••' : 'Paste your key'} onChange={(e) => setKey(e.target.value)} />
                  <button className="btn" disabled={!key.trim()} onClick={() => attempt(async () => { await call('detect.setKey', key); setKey(''); useStore.getState().toast('Key saved (encrypted on this PC)', 'success') })}>Save</button></div></label>
            )}
            <label className="field"><span>Microphone (use the desk feed from the mixer if you can)</span>
              <select className="select" disabled={listening} value={s.detect.micDeviceId ?? ''} onChange={(e) => det({ micDeviceId: e.target.value || null })}>
                <option value="">Windows default microphone</option>
                {mics.map((m) => <option key={m.deviceId} value={m.deviceId}>{m.label || 'Microphone'}</option>)}
              </select></label>
            <label className="field"><span>How sure before showing a verse ({Math.round(s.detect.threshold * 100)}%)</span>
              <input type="range" min={0.6} max={0.95} step={0.05} value={s.detect.threshold} onChange={(e) => det({ threshold: Number(e.target.value) })} /></label>
            <label className="field"><span>Bible for English speech</span>
              <select className="select" value={s.detect.bibleEn ?? ''} onChange={(e) => det({ bibleEn: e.target.value || null })}>
                {bibles.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select></label>
            <label className="field"><span>Bible for French speech</span>
              <select className="select" value={s.detect.bibleFr ?? ''} onChange={(e) => det({ bibleFr: e.target.value || null })}>
                {bibles.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select></label>
          </div>
          <p className="muted">Nothing you say is recorded or saved. Only the matched reference (for example “Jean 3:16”) is kept in the history. The offline model downloads once from Hugging Face the first time you press Start listening.</p>
        </>
      )}

      {tab === 'alerts' && (
        <div className="grid2">
          <label className="field"><span>Text colour</span><input type="color" value={s.alert.color} onChange={(e) => save({ alert: { ...s.alert, color: e.target.value } })} /></label>
          <label className="field"><span>Background</span><input type="color" value={s.alert.background} onChange={(e) => save({ alert: { ...s.alert, background: e.target.value } })} /></label>
          <label className="field"><span>Text size</span><input className="input" type="number" min={20} max={120} value={s.alert.size} onChange={(e) => save({ alert: { ...s.alert, size: Number(e.target.value) } })} /></label>
          <label className="field"><span>Seconds on screen</span><input className="input" type="number" min={3} max={120} value={s.alert.seconds} onChange={(e) => save({ alert: { ...s.alert, seconds: Number(e.target.value) } })} /></label>
          <label className="field"><span>Position</span>
            <select className="select" value={s.alert.position} onChange={(e) => save({ alert: { ...s.alert, position: e.target.value as 'top' | 'bottom' } })}>
              <option value="bottom">Bottom</option><option value="top">Top</option>
            </select></label>
        </div>
      )}
    </Modal>
  )
}

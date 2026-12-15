import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { Settings } from '@shared/types'
import type { ApiBibleChoice } from '@shared/online-bibles'
import { call } from '../api'
import { Modal } from '../components/Modal'
import { attempt, useStore } from '../store'
import { detectEngine } from '../detect/engine'
import { DEFAULT_TAGS, safeTag, type TagDef } from '@shared/tags'

type Tab = 'general' | 'listening' | 'network' | 'alerts' | 'tags'
interface LanInfo { running: boolean; port: number; urls: string[]; error?: string; clients: number }

const TAB_LABEL: Record<Tab, string> = { general: 'General', listening: 'Listening (verse detection)', network: 'Stage & OBS', alerts: 'Alerts', tags: 'Formatting tags' }

function UrlRow({ label, url }: { label: string; url: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="row">
      <span className="muted url-label">{label}</span>
      <code className="input grow mono truncate" style={{ display: 'flex', alignItems: 'center', userSelect: 'all' }}>{url}</code>
      <button className="btn" onClick={() => navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })}>{copied ? 'Copied' : 'Copy'}</button>
    </div>
  )
}

/** Go Live switches the OBS scene (obs-websocket 5, built into OBS 28+). */
function ObsSwitchSettings({ s, save }: { s: Settings; save: (patch: Partial<Settings>) => unknown }) {
  const o = s.obs
  const set = (patch: Partial<Settings['obs']>) => save({ obs: { ...o, ...patch } })
  const [password, setPassword] = useState('')
  const [scenes, setScenes] = useState<string[] | null>(null)
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const load = async () => {
    setBusy(true)
    setStatus(null)
    try {
      const r = await call<{ version: string; scenes: string[]; current: string }>('obs.scenes')
      setScenes(r.scenes)
      setStatus({ ok: true, text: `Connected to OBS ${r.version}. ${r.scenes.length} scenes.` })
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message })
    } finally { setBusy(false) }
  }
  const test = async () => {
    setBusy(true)
    try {
      const r = await call<{ switched: boolean; studioMode: boolean }>('obs.test')
      setStatus({ ok: true, text: r.switched ? `OBS switched to “${o.scene}”${r.studioMode ? ' (Studio Mode transition)' : ''}.` : `“${o.scene}” is already on air in OBS.` })
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message })
    } finally { setBusy(false) }
  }
  const options = scenes ?? (o.scene ? [o.scene] : [])
  return (
    <div className="col" style={{ gap: 'var(--space-4)', marginTop: 'var(--space-4)' }}>
      <div className="url-group-head">Switch OBS when I go live</div>
      <label className="row"><input type="checkbox" checked={o.switchOnLive} onChange={(e) => set({ switchOnLive: e.target.checked })} /> Go Live puts the scripture scene on air in OBS (no need to touch OBS)</label>
      <div className="grid2">
        <label className="field"><span>OBS address (this PC: 127.0.0.1)</span>
          <input className="input" defaultValue={o.host} onBlur={(e) => { const h = e.target.value.trim() || '127.0.0.1'; if (h !== o.host) set({ host: h }) }} /></label>
        <label className="field"><span>WebSocket port</span>
          <input className="input" type="number" min={1} max={65535} defaultValue={o.port} onBlur={(e) => { const p = Number(e.target.value); if (p >= 1 && p <= 65535 && p !== o.port) set({ port: p }) }} /></label>
        <label className="field"><span>WebSocket password {o.passwordSet ? '(saved)' : ''}</span>
          <div className="row"><input className="input grow" type="password" value={password} placeholder={o.passwordSet ? '••••••••' : 'From OBS: Show Connect Info'} onChange={(e) => setPassword(e.target.value)} />
            <button className="btn" onClick={() => attempt(async () => { await call('obs.setPassword', password); setPassword('') })}>Save</button></div></label>
        <label className="field"><span>Go Live switches for</span>
          <select className="select" value={o.switchFor} onChange={(e) => set({ switchFor: e.target.value as Settings['obs']['switchFor'] })}>
            <option value="bible">Bible verses only</option>
            <option value="all">Everything I put live (songs, pictures too)</option>
          </select></label>
        <label className="field"><span>Scripture scene in OBS</span>
          <select className="select" value={o.scene} onChange={(e) => set({ scene: e.target.value })}>
            <option value="">{scenes ? 'Choose the scene' : 'Press “Load scenes from OBS”'}</option>
            {options.map((n) => <option key={n} value={n}>{n}</option>)}
          </select></label>
        <div className="row" style={{ alignSelf: 'end' }}>
          <button className="btn" disabled={busy} onClick={load}>Load scenes from OBS</button>
          <button className="btn" disabled={busy || !o.scene} onClick={test}>Test switch</button>
        </div>
      </div>
      {status && <div className={status.ok ? 'muted' : 'field-error'}>{status.text}</div>}
      <p className="muted">In OBS: Tools ▸ WebSocket Server Settings ▸ tick “Enable WebSocket server”, then “Show Connect Info” for the port and password. OBS uses its current transition (Fade, Cut…). In Studio Mode the scene goes to Preview and then the transition runs. If OBS runs on this PC, the address is 127.0.0.1. ChurchPresenter's own server uses port {s.lan.port}, so OBS keeps its own port (normally 4455).</p>
    </div>
  )
}

/** ESV from Crossway's free ESV API: the church pastes its own key here; it is kept encrypted. */
function EsvSettings({ s }: { s: Settings }) {
  const [key, setKey] = useState('')
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const setEsvKey = (k: string) => attempt(async () => {
    await call('esv.setKey', k)
    setKey('')
    setStatus(null)
    await useStore.getState().loadAll() // the ESV appears in (or leaves) the Bible lists
  })
  const test = async () => {
    setBusy(true)
    try {
      await call('esv.test')
      setStatus({ ok: true, text: 'The ESV service answered. Pick “ESV · English Standard Version (online)” in the Bible tab.' })
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message })
    } finally { setBusy(false) }
  }
  return (
    <div className="col" style={{ gap: 'var(--space-3)', marginTop: 'var(--space-4)' }}>
      <div className="url-group-head">ESV (English Standard Version, read online)</div>
      <label className="field"><span>ESV API key {s.esvKeySet ? '(saved)' : ''}</span>
        <div className="row"><input className="input grow" type="password" value={key} placeholder={s.esvKeySet ? '••••••••' : 'From api.esv.org: My Applications'} onChange={(e) => setKey(e.target.value)} />
          <button className="btn" disabled={!key.trim()} onClick={() => setEsvKey(key)}>Save</button>
          <button className="btn" disabled={busy || !s.esvKeySet} onClick={test}>Test</button>
          {s.esvKeySet && <button className="btn ghost" onClick={() => setEsvKey('')}>Remove</button>}</div></label>
      {status && <div className={status.ok ? 'muted' : 'field-error'}>{status.text}</div>}
      <p className="muted">Each passage is read from Crossway's ESV service when you show it, so it needs internet. Without internet the installed English Bible (ASV) is shown instead, and the app says so. Crossway's free key is for non-commercial church use: at most 500 verses at a time, and the ESV notice stays in the footer.</p>
    </div>
  )
}

const LANG_LABEL: Record<ApiBibleChoice['language'], string> = { en: 'English', fr: 'French', other: 'Other languages' }

function ApiBibleSettings({ s }: { s: Settings }) {
  const [key, setKey] = useState('')
  const [list, setList] = useState<ApiBibleChoice[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const chosen = new Set(s.apiBible.chosen.map((c) => c.bibleId))
  const setApiKey = (k: string) => attempt(async () => {
    await call('apibible.setKey', k)
    setKey('')
    setList(null)
    setError(null)
    await useStore.getState().loadAll()
  })
  const load = async () => {
    setBusy(true)
    setError(null)
    try { setList(await call<ApiBibleChoice[]>('apibible.list')) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const toggle = (b: ApiBibleChoice, on: boolean) => attempt(async () => {
    const next = on ? [...s.apiBible.chosen.filter((c) => c.bibleId !== b.bibleId), b] : s.apiBible.chosen.filter((c) => c.bibleId !== b.bibleId)
    await call('apibible.setChosen', next)
    await useStore.getState().loadAll() // the Bible lists gain or lose it
  })
  // the ones already added stay visible even before the list is loaded again
  const shown = list ?? s.apiBible.chosen
  return (
    <div className="col" style={{ gap: 'var(--space-3)', marginTop: 'var(--space-4)' }}>
      <div className="url-group-head">API.Bible (more Bibles, read online)</div>
      <label className="field"><span>API.Bible key {s.apiBible.keySet ? '(saved)' : ''}</span>
        <div className="row"><input className="input grow" type="password" value={key} placeholder={s.apiBible.keySet ? '••••••••' : 'From api.bible: your app\'s API key'} onChange={(e) => setKey(e.target.value)} />
          <button className="btn" disabled={!key.trim()} onClick={() => setApiKey(key)}>Save</button>
          <button className="btn" disabled={busy || !s.apiBible.keySet} onClick={load}>{busy ? 'Loading…' : 'Load my Bibles'}</button>
          {s.apiBible.keySet && <button className="btn ghost" onClick={() => setApiKey('')}>Remove</button>}</div></label>
      {error && <div className="field-error">{error}</div>}
      {s.apiBible.keySet && shown.length > 0 && (
        <div className="col" style={{ gap: 'var(--space-2)', maxHeight: 240, overflowY: 'auto' }}>
          {(['en', 'fr', 'other'] as const).map((lang) => {
            const group = shown.filter((b) => b.language === lang)
            if (!group.length) return null
            return (
              <div key={lang} className="col" style={{ gap: 'var(--space-1)' }}>
                <div className="muted">{LANG_LABEL[lang]}</div>
                {group.map((b) => (
                  <label key={b.bibleId} className="row" style={{ gap: 'var(--space-2)' }}>
                    <input type="checkbox" checked={chosen.has(b.bibleId)} onChange={(e) => toggle(b, e.target.checked)} />
                    <span>{b.abbreviation} · {b.name}</span>
                  </label>
                ))}
              </div>
            )
          })}
        </div>
      )}
      {list && list.length === 0 && <div className="muted">This key can't read any Bibles yet.</div>}
      <p className="muted">Tick the Bibles you want. They then appear in the Bible tab's two version boxes, and under Listening as the Bible for English or French speech. The list shows only what your API.Bible account may use: the NIV appears there only once Biblica has approved your account. Passages are read when you show them, so they need internet. Without internet the installed Bible of the same language (ASV or LSG) is shown instead, and the app says so.</p>
    </div>
  )
}

/** S12 + S28 settings. Changes save immediately. */
export function SettingsDialog({ onClose }: { onClose(): void }) {
  const { settings, themes, bibles, updateSettings, modal } = useStore()
  const [tab, setTab] = useState<Tab>((modal?.id as Tab) || 'general')
  const [lan, setLan] = useState<LanInfo | null>(null)
  useEffect(() => {
    if (tab !== 'network') return
    const load = () => call<LanInfo>('lan.info').then(setLan).catch(() => {})
    load()
    const t = setInterval(load, 2000)
    return () => clearInterval(t)
  }, [tab])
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
        {(['general', 'listening', 'network', 'alerts', 'tags'] as Tab[]).map((t) => (
          <button key={t} className="tab" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{TAB_LABEL[t]}</button>
        ))}
      </div>

      {tab === 'general' && (
        <>
          <div className="grid2">
            <label className="field"><span>Default theme</span>
              <select className="select" value={s.globalThemeId ?? ''} onChange={(e) => save({ globalThemeId: e.target.value })}>
                {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select></label>
            <label className="field"><span>Theme for scripture</span>
              <select className="select" value={s.scriptureThemeId ?? ''} onChange={(e) => save({ scriptureThemeId: e.target.value || null })}>
                <option value="">Same as songs</option>
                {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select></label>
            <label className="field"><span>Pictures on the projector</span>
              <select className="select" value={s.pictureFit} onChange={(e) => save({ pictureFit: e.target.value as Settings['pictureFit'] })}>
                <option value="whole">Show the whole picture (soft edges fill the screen)</option>
                <option value="fill">Fill the screen (edges may be cut)</option>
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
          <label className="row"><input type="checkbox" checked={s.dualLanguage} onChange={(e) => save({ dualLanguage: e.target.checked })} /> Show every scripture in both languages (French on top, English underneath)</label>
          <label className="row"><input type="checkbox" checked={s.showVerseNumbers} onChange={(e) => save({ showVerseNumbers: e.target.checked })} /> Show verse numbers on Bible slides</label>
          <EsvSettings s={s} />
          <ApiBibleSettings s={s} />
          <UsageReport />
          <label className="row"><input type="checkbox" checked={s.mediaAutoplay} onChange={(e) => save({ mediaAutoplay: e.target.checked })} /> Start audio and video as soon as they go live</label>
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
            <label className="field"><span>Microphone boost ({(s.detect.micBoost ?? 1).toFixed(1)}×): raise it if the speaker is far from the microphone</span>
              <input type="range" min={1} max={8} step={0.5} value={s.detect.micBoost ?? 1} onChange={(e) => { const n = Number(e.target.value); detectEngine.setBoost(n); det({ micBoost: n }) }} /></label>
            <label className="field row" style={{ gap: 'var(--space-2)' }}>
              <input type="checkbox" disabled={listening} checked={!!s.detect.cleanNoise} onChange={(e) => det({ cleanNoise: e.target.checked })} />
              <span>Reduce background noise (can cut out a distant speaker; leave off in the hall)</span></label>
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

      {tab === 'network' && (
        <>
          <div className="grid2">
            <label className="row"><input type="checkbox" checked={s.lan.enabled} onChange={(e) => save({ lan: { ...s.lan, enabled: e.target.checked } })} /> Share on the network (OBS, stage tablets, phone remote)</label>
            <span className={lan?.running ? 'badge ok' : 'badge'}>{lan?.running ? `Running · ${lan.clients} connected` : 'Off'}</span>
            <label className="field"><span>Port</span>
              <input className="input" type="number" min={1024} max={65535} defaultValue={s.lan.port} onBlur={(e) => { const p = Number(e.target.value); if (p >= 1024 && p <= 65535 && p !== s.lan.port) save({ lan: { ...s.lan, port: p } }) }} /></label>
            <label className="field"><span>PIN for the phone remote (empty = no PIN)</span>
              <input className="input" inputMode="numeric" defaultValue={s.lan.pin} onBlur={(e) => save({ lan: { ...s.lan, pin: e.target.value.trim() } })} /></label>
          </div>
          {lan?.error && <div className="field-error">{lan.error}</div>}
          {lan?.running && (
            <div className="col">
              <UrlRow label="OBS Browser Source (on this PC)" url={`http://localhost:${lan.port}/#/obs`} />
              {lan.urls.filter((u) => !u.includes('localhost')).slice(0, 2).map((u, i, all) => (
                <div key={u} className="col url-group" style={{ gap: 'var(--space-3)' }}>
                  {all.length > 1 && <div className="url-group-head">{i === 0 ? 'Network address' : 'Other network address'} · {u.replace(/^http:\/\//, '').replace(/:\d+$/, '')}</div>}
                  <UrlRow label="OBS on another PC" url={`${u}/#/obs`} />
                  <UrlRow label="Stage view (tablet, TV)" url={`${u}/#/stage`} />
                  <UrlRow label="Chord view (band)" url={`${u}/#/chords`} />
                  <UrlRow label="Phone remote" url={`${u}/#/remote`} />
                </div>
              ))}
            </div>
          )}
          <div className="grid2">
            <label className="field"><span>Theme for OBS</span>
              <select className="select" value={s.obs.themeId ?? ''} onChange={(e) => save({ obs: { ...s.obs, themeId: e.target.value || null } })}>
                <option value="">Same as the projector</option>
                {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select></label>
            <label className="row"><input type="checkbox" checked={s.obs.transparent} onChange={(e) => save({ obs: { ...s.obs, transparent: e.target.checked } })} /> Transparent background in OBS (words over the camera)</label>
          </div>
          <p className="muted">In OBS: Sources ▸ + ▸ Browser. Paste the OBS address, set width 1920 and height 1080, and untick “Shutdown source when not visible”. Put it above the camera source. The “Lower third (for the stream)” theme puts the words at the bottom.</p>
          <ObsSwitchSettings s={s} save={save} />
        </>
      )}

      {tab === 'tags' && <TagsEditor tags={s.customTags} onSave={(customTags) => save({ customTags })} />}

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
          <label className="row"><input type="checkbox" checked={s.alert.scroll} onChange={(e) => save({ alert: { ...s.alert, scroll: e.target.checked } })} /> Scroll the message across the screen</label>
        </div>
      )}
    </Modal>
  )
}

/** S13: custom {tag} styles for lyrics and slides. */
function TagsEditor({ tags, onSave }: { tags: TagDef[]; onSave(t: TagDef[]): void }) {
  const [draft, setDraft] = useState<TagDef>({ tag: '', description: '', open: '<span style="color:#00ffff">', close: '</span>' })
  const taken = [...DEFAULT_TAGS, ...tags].some((t) => t.tag === draft.tag)
  const ok = draft.tag && !taken && safeTag(draft)
  return (
    <>
      <p className="muted">Wrap words in a tag to style them, for example {'{st}'}bold{'{/st}'}. Your own tags can use simple HTML with a style.</p>
      <ul className="list">
        {tags.map((t) => (
          <li key={t.tag} className="list-row">
            <code className="chip">{`{${t.tag}}`}</code><span className="grow truncate">{t.description}</span>
            <span dangerouslySetInnerHTML={{ __html: safeTag(t) ? `${t.open}Sample${t.close}` : '' }} />
            <button className="btn icon ghost danger" aria-label={`Delete ${t.tag}`} onClick={() => onSave(tags.filter((x) => x.tag !== t.tag))}><Trash2 /></button>
          </li>
        ))}
        {DEFAULT_TAGS.map((t) => (
          <li key={t.tag} className="list-row"><code className="chip">{`{${t.tag}}`}</code><span className="grow muted">{t.description} (built in)</span></li>
        ))}
      </ul>
      <div className="grid2">
        <label className="field"><span>Tag (letters and numbers)</span><input className="input mono" value={draft.tag} onChange={(e) => setDraft({ ...draft, tag: e.target.value.trim() })} /></label>
        <label className="field"><span>Description</span><input className="input" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
        <label className="field"><span>Start HTML</span><input className="input mono" value={draft.open} onChange={(e) => setDraft({ ...draft, open: e.target.value })} /></label>
        <label className="field"><span>End HTML</span><input className="input mono" value={draft.close} onChange={(e) => setDraft({ ...draft, close: e.target.value })} /></label>
      </div>
      {draft.tag && taken && <div className="field-error">That tag name is already used.</div>}
      {draft.tag && !taken && !safeTag(draft) && <div className="field-error">Only simple tags like &lt;span style="…"&gt; are allowed.</div>}
      <button className="btn" disabled={!ok} onClick={() => { onSave([...tags, draft]); setDraft({ ...draft, tag: '', description: '' }) }}>Add tag</button>
    </>
  )
}

/** S26: which songs were shown, for the church's CCLI report. */
function UsageReport() {
  const today = new Date().toISOString().slice(0, 10)
  const [from, setFrom] = useState(`${today.slice(0, 4)}-01-01`)
  const [to, setTo] = useState(today)
  const end = () => new Date(new Date(to).getTime() + 86_400_000).toISOString()
  return (
    <fieldset className="fieldset"><legend>Song usage (for CCLI reports)</legend>
      <div className="row">
        <label className="row"><span className="muted">From</span><input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="row"><span className="muted">To</span><input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <span className="grow" />
        <button className="btn" onClick={() => attempt(async () => { const p = await call('usage.exportCsv', new Date(from).toISOString(), end()); if (p) useStore.getState().toast('Report saved', 'success') })}>Save as CSV</button>
        <button className="btn ghost danger" onClick={() => confirm(`Delete usage records before ${from}?`) && attempt(async () => { const n = await call<number>('usage.clearBefore', new Date(from).toISOString()); useStore.getState().toast(`Deleted ${n} old records`) })}>Clear older</button>
      </div>
      <span className="muted">A song is counted each time it goes live.</span>
    </fieldset>
  )
}

// Talks to OBS through obs-websocket 5 (built into OBS 28 and later) so that Go Live in
// ChurchPresenter can put the scripture scene on the stream by itself. One connection is
// kept open and reopened on the next request if OBS was closed or restarted.
import { createHash } from 'node:crypto'
import WebSocket from 'ws'

/** obs-websocket 5 authentication string: base64(sha256(base64(sha256(password + salt)) + challenge)). */
export function obsAuth(password: string, salt: string, challenge: string): string {
  const secret = createHash('sha256').update(password + salt).digest('base64')
  return createHash('sha256').update(secret + challenge).digest('base64')
}

export class ObsError extends Error {}

type Pending = { resolve: (data: any) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }

export interface SwitchResult { scene: string; switched: boolean; studioMode: boolean }

export class ObsClient {
  private ws: WebSocket | null = null
  private ready: Promise<void> | null = null
  private key = ''
  private seq = 0
  private pending = new Map<string, Pending>()

  constructor(private timeoutMs = 4000) {}

  /** Opens (or reuses) the connection to OBS at `url`. */
  private connect(url: string, password: string | null): Promise<void> {
    const key = `${url}|${password ?? ''}`
    if (this.ready && this.key === key && this.ws?.readyState === WebSocket.OPEN) return this.ready
    this.close()
    this.key = key
    const ws = new WebSocket(url, 'obswebsocket.json', { handshakeTimeout: this.timeoutMs })
    this.ws = ws
    this.ready = new Promise<void>((resolve, reject) => {
      let settled = false
      const done = (e?: Error) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (e) { reject(e); if (this.ws === ws) this.close() } else resolve()
      }
      const timer = setTimeout(() => done(new ObsError(`OBS did not answer at ${url}. Is OBS open, with the WebSocket server turned on?`)), this.timeoutMs)
      ws.on('error', (err: NodeJS.ErrnoException) => {
        done(new ObsError(err.code === 'ECONNREFUSED'
          ? `Can't reach OBS at ${url}. Open OBS and turn on Tools ▸ WebSocket Server Settings ▸ Enable WebSocket server.`
          : `Can't reach OBS at ${url}: ${err.message}`))
      })
      ws.on('close', (code) => {
        if (code === 4009) done(new ObsError('OBS refused the WebSocket password. Copy it again from OBS (Tools ▸ WebSocket Server Settings ▸ Show Connect Info).'))
        else done(new ObsError(`OBS closed the connection (code ${code}).`))
        for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new ObsError('The connection to OBS closed.')) }
        this.pending.clear()
        if (this.ws === ws) { this.ws = null; this.ready = null }
      })
      ws.on('message', (raw) => {
        let msg: { op: number; d: any }
        try { msg = JSON.parse(raw.toString()) } catch { return }
        if (msg.op === 0) { // Hello
          const auth = msg.d?.authentication
          if (auth && !password) { done(new ObsError('OBS asks for a WebSocket password. Paste it in Settings ▸ Stage & OBS.')); return }
          ws.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, eventSubscriptions: 0, ...(auth ? { authentication: obsAuth(password!, auth.salt, auth.challenge) } : {}) } }))
        } else if (msg.op === 2) { // Identified
          done()
        } else if (msg.op === 7) { // RequestResponse
          const p = this.pending.get(msg.d?.requestId)
          if (!p) return
          this.pending.delete(msg.d.requestId)
          clearTimeout(p.timer)
          const st = msg.d.requestStatus ?? {}
          if (st.result) p.resolve(msg.d.responseData ?? {})
          else p.reject(new ObsError(st.code === 600 ? `OBS has no scene with that name.` : `OBS said no to ${msg.d.requestType}${st.comment ? `: ${st.comment}` : ''} (code ${st.code}).`))
        }
      })
    })
    return this.ready
  }

  private async request<T = any>(url: string, password: string | null, requestType: string, requestData?: Record<string, unknown>): Promise<T> {
    await this.connect(url, password)
    const ws = this.ws
    if (!ws || ws.readyState !== WebSocket.OPEN) throw new ObsError('Not connected to OBS.')
    const requestId = `cp${++this.seq}`
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(requestId); reject(new ObsError(`OBS did not answer ${requestType}.`)) }, this.timeoutMs)
      this.pending.set(requestId, { resolve, reject, timer })
      ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, ...(requestData ? { requestData } : {}) } }))
    })
  }

  /** OBS version and the names of its scenes, for the settings screen. */
  async scenes(url: string, password: string | null): Promise<{ version: string; scenes: string[]; current: string }> {
    const v = await this.request(url, password, 'GetVersion')
    const r = await this.request(url, password, 'GetSceneList')
    // OBS lists scenes bottom-up; show them top-down as in its Scenes dock
    const scenes = ((r.scenes ?? []) as { sceneName: string; sceneIndex: number }[])
      .slice().sort((a, b) => b.sceneIndex - a.sceneIndex).map((s) => s.sceneName)
    return { version: v.obsVersion ?? '', scenes, current: r.currentProgramSceneName ?? '' }
  }

  /**
   * Puts `scene` on air with OBS's current transition. In Studio Mode it is loaded into
   * OBS's preview and the transition is triggered; otherwise the program scene is set.
   * Does nothing when the scene is already on air.
   */
  async switchTo(url: string, password: string | null, scene: string): Promise<SwitchResult> {
    const { studioModeEnabled } = await this.request<{ studioModeEnabled: boolean }>(url, password, 'GetStudioModeEnabled')
    const prog = await this.request<{ currentProgramSceneName?: string; sceneName?: string }>(url, password, 'GetCurrentProgramScene')
    if ((prog.currentProgramSceneName ?? prog.sceneName) === scene) return { scene, switched: false, studioMode: studioModeEnabled }
    try {
      if (studioModeEnabled) {
        await this.request(url, password, 'SetCurrentPreviewScene', { sceneName: scene })
        await this.request(url, password, 'TriggerStudioModeTransition')
      } else {
        await this.request(url, password, 'SetCurrentProgramScene', { sceneName: scene })
      }
    } catch (e) {
      if (e instanceof ObsError && /no scene/.test(e.message)) throw new ObsError(`OBS has no scene called “${scene}”. Pick the scene again in Settings ▸ Stage & OBS.`)
      throw e
    }
    return { scene, switched: true, studioMode: studioModeEnabled }
  }

  close(): void {
    const ws = this.ws
    this.ws = null
    this.ready = null
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      try { ws.terminate() } catch { /* already gone */ }
    }
  }
}

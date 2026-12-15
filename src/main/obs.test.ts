import { afterEach, describe, expect, it } from 'vitest'
import { WebSocketServer } from 'ws'
import { ObsClient, obsAuth } from './obs'

// A small stand-in for OBS's obs-websocket 5 server.
function fakeObs(opts: { password?: string; studio?: boolean; program?: string; scenes?: string[] }) {
  const wss = new WebSocketServer({ port: 0 })
  const calls: { type: string; data?: any }[] = []
  let program = opts.program ?? 'Camera 1'
  let preview = program
  const scenes = opts.scenes ?? ['Camera 1', 'Camera 2', 'Scripture']
  wss.on('connection', (ws) => {
    const salt = 'salt123', challenge = 'chal456'
    ws.send(JSON.stringify({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1, ...(opts.password ? { authentication: { salt, challenge } } : {}) } }))
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString())
      if (m.op === 1) {
        if (opts.password && m.d.authentication !== obsAuth(opts.password, salt, challenge)) { ws.close(4009, 'auth'); return }
        ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }))
        return
      }
      if (m.op !== 6) return
      const { requestType: type, requestId, requestData: data } = m.d
      calls.push({ type, data })
      const ok = (responseData: any = {}) => ws.send(JSON.stringify({ op: 7, d: { requestType: type, requestId, requestStatus: { result: true, code: 100 }, responseData } }))
      const fail = (code: number) => ws.send(JSON.stringify({ op: 7, d: { requestType: type, requestId, requestStatus: { result: false, code } } }))
      if (type === 'GetVersion') ok({ obsVersion: '31.0.0' })
      else if (type === 'GetSceneList') ok({ currentProgramSceneName: program, scenes: scenes.map((sceneName, i) => ({ sceneName, sceneIndex: scenes.length - 1 - i })) })
      else if (type === 'GetStudioModeEnabled') ok({ studioModeEnabled: !!opts.studio })
      else if (type === 'GetCurrentProgramScene') ok({ currentProgramSceneName: program })
      else if (type === 'SetCurrentProgramScene' || type === 'SetCurrentPreviewScene') {
        if (!scenes.includes(data.sceneName)) return fail(600)
        if (type === 'SetCurrentProgramScene') program = data.sceneName; else preview = data.sceneName
        ok()
      } else if (type === 'TriggerStudioModeTransition') { program = preview; ok() }
      else fail(204)
    })
  })
  const url = new Promise<string>((r) => wss.on('listening', () => r(`ws://127.0.0.1:${(wss.address() as any).port}`)))
  return { wss, url, calls, get program() { return program } }
}

let servers: WebSocketServer[] = []
const client = new ObsClient(1500)
afterEach(() => { client.close(); servers.forEach((s) => s.close()); servers = [] })

describe('OBS client', () => {
  it('computes the obs-websocket 5 auth string', () => {
    // documented example: password "supersecretpassword", salt and challenge from the protocol docs
    expect(obsAuth('supersecretpassword', 'lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=', '+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY='))
      .toBe('1Ct943GAT+6YQUUX47Ia/ncufilbe6+oD6lY+5kaCu4=')
  })

  it('lists scenes top-down after a password login', async () => {
    const obs = fakeObs({ password: 'pw' }); servers.push(obs.wss)
    const r = await client.scenes(await obs.url, 'pw')
    expect(r.scenes).toEqual(['Camera 1', 'Camera 2', 'Scripture'])
    expect(r.version).toBe('31.0.0')
  })

  it('sets the program scene when Studio Mode is off, and skips when already on air', async () => {
    const obs = fakeObs({}); servers.push(obs.wss)
    const url = await obs.url
    expect(await client.switchTo(url, null, 'Scripture')).toMatchObject({ switched: true, studioMode: false })
    expect(obs.program).toBe('Scripture')
    expect(await client.switchTo(url, null, 'Scripture')).toMatchObject({ switched: false })
    expect(obs.calls.filter((c) => c.type === 'SetCurrentProgramScene')).toHaveLength(1)
  })

  it('uses preview + transition in Studio Mode', async () => {
    const obs = fakeObs({ studio: true }); servers.push(obs.wss)
    await client.switchTo(await obs.url, null, 'Scripture')
    expect(obs.calls.map((c) => c.type)).toEqual(['GetStudioModeEnabled', 'GetCurrentProgramScene', 'SetCurrentPreviewScene', 'TriggerStudioModeTransition'])
    expect(obs.program).toBe('Scripture')
  })

  it('explains a wrong password, a missing scene and OBS being closed', async () => {
    const obs = fakeObs({ password: 'right' }); servers.push(obs.wss)
    const url = await obs.url
    await expect(client.switchTo(url, 'wrong', 'Scripture')).rejects.toThrow(/password/)
    await expect(client.switchTo(url, null, 'Scripture')).rejects.toThrow(/asks for a WebSocket password/)
    await expect(client.switchTo(url, 'right', 'Nope')).rejects.toThrow(/no scene called “Nope”/)
    await expect(client.scenes('ws://127.0.0.1:1', null)).rejects.toThrow(/Can't reach OBS/)
  })
})

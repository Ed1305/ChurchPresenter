// When a page is opened in a normal browser (OBS Browser Source, a tablet, a phone) there is
// no Electron preload, so window.cp is provided here over a WebSocket to the app's LAN server.
// It reconnects on its own and re-sends the live state, so a dropped Wi-Fi link heals itself.

type Listener = (payload: any) => void

export const isBrowser = typeof window !== 'undefined' && !(window as any).cp

export type ConnState = 'connecting' | 'open' | 'closed'
const connListeners = new Set<(s: ConnState) => void>()
let connState: ConnState = 'connecting'
export const onConnection = (cb: (s: ConnState) => void) => { connListeners.add(cb); cb(connState); return () => { connListeners.delete(cb) } }
const setConn = (s: ConnState) => { connState = s; connListeners.forEach((l) => l(s)) }

if (isBrowser) {
  const listeners = new Map<string, Set<Listener>>()
  const pending = new Map<number, (r: any) => void>()
  let ws: WebSocket | null = null
  let seq = 0
  let backoff = 500
  let pin = localStorage.getItem('cp-pin') ?? ''

  const emit = (event: string, payload: unknown) => listeners.get(event)?.forEach((l) => l(payload))

  const send = (method: string, args: unknown[], extra: object = {}) =>
    new Promise<any>((resolve) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) { resolve({ ok: false, error: 'Not connected to ChurchPresenter.' }); return }
      const id = ++seq
      pending.set(id, resolve)
      ws.send(JSON.stringify({ id, method, args, ...extra }))
      setTimeout(() => { if (pending.delete(id)) resolve({ ok: false, error: 'ChurchPresenter did not answer.' }) }, 8000)
    })

  const connect = () => {
    setConn('connecting')
    const sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
    ws = sock
    sock.onopen = async () => {
      backoff = 500
      setConn('open')
      if (pin) await send('lan.auth', [], { pin })
      const s = await send('live.state', [])
      if (s.ok) emit('live:state', s.data)
      const st = await send('settings.get', [])
      if (st.ok) emit('settings:changed', st.data)
    }
    sock.onmessage = (e) => {
      const m = JSON.parse(e.data)
      if (m.event) emit(m.event, m.payload)
      else if (m.id && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id) }
    }
    sock.onclose = () => {
      setConn('closed')
      pending.forEach((r) => r({ ok: false, error: 'Connection lost.' }))
      pending.clear()
      setTimeout(connect, backoff)
      backoff = Math.min(backoff * 2, 5000)
    }
  }
  connect()

  ;(window as any).cpIsBrowser = true
  ;(window as any).cp = {
    call: (method: string, ...args: unknown[]) => send(method, args),
    on(event: string, cb: Listener) {
      const set = listeners.get(event) ?? new Set()
      set.add(cb)
      listeners.set(event, set)
      return () => set.delete(cb)
    },
    sendAudio() {},
    async auth(p: string) {
      const r = await send('lan.auth', [], { pin: p })
      if (r.ok) { pin = p; localStorage.setItem('cp-pin', p) }
      return r
    }
  }
}

// Local network server: serves the stage view, the phone remote and the OBS overlay to any
// device on the church network, and streams the live state to them over a WebSocket.
//   http://<pc>:4316/#/obs     -> OBS Browser Source (transparent overlay)
//   http://<pc>:4316/#/stage   -> tablets / monitors for singers and band
//   http://<pc>:4316/#/remote  -> phone remote (PIN-protected if a PIN is set)
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { pickLanAddresses } from '@shared/net'
import { basename, extname, join, normalize, sep } from 'node:path'
import { WebSocketServer, WebSocket } from 'ws'

type Call = (method: string, args: unknown[]) => Promise<{ ok: boolean; data?: unknown; error?: string }>

const READ = new Set(['live.state', 'live.service', 'settings.get', 'themes.list', 'bibles.list', 'songs.search', 'songs.get', 'bibles.lookup', 'bibles.parse', 'bibles.searchText', 'lan.whoami'])
const WRITE = new Set(['live.goLive', 'live.preview', 'live.previewToLive', 'live.setSlide', 'live.next', 'live.prev', 'live.stepItem', 'live.blank', 'live.alert', 'live.clear', 'service.add', 'themes.setGlobal', 'live.mediaPlay', 'live.mediaPause', 'live.mediaSeek'])

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.opus': 'audio/ogg'
}

export interface LanStatus { running: boolean; port: number; urls: string[]; error?: string; clients: number }

export class LanServer {
  private server: Server | null = null
  private wss: WebSocketServer | null = null
  private status: LanStatus = { running: false, port: 0, urls: [], clients: 0 }

  constructor(private opts: { rendererDir: string; mediaDir: string; devUrl?: string; call: Call; getPin: () => string }) {}

  get info(): LanStatus { return { ...this.status, clients: this.wss?.clients.size ?? 0 } }

  async start(port: number): Promise<LanStatus> {
    await this.stop()
    const server = createServer((req, res) => this.serve(req, res))
    const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 })
    server.on('upgrade', (req, socket, head) => {
      if (!req.url?.startsWith('/ws')) { socket.destroy(); return }
      wss.handleUpgrade(req, socket, head, (ws) => this.onSocket(ws))
    })
    this.server = server
    this.wss = wss
    await new Promise<void>((resolve) => {
      server.once('error', (e: NodeJS.ErrnoException) => {
        this.status = { running: false, port, urls: [], clients: 0, error: e.code === 'EADDRINUSE' ? `Port ${port} is already used by another program. Pick another port.` : e.message }
        resolve()
      })
      server.listen(port, '0.0.0.0', () => {
        this.status = { running: true, port, urls: lanUrls(port), clients: 0 }
        resolve()
      })
    })
    return this.info
  }

  async stop(): Promise<void> {
    this.wss?.clients.forEach((c) => c.terminate())
    this.wss?.close()
    await new Promise<void>((r) => (this.server ? this.server.close(() => r()) : r()))
    this.server = null
    this.wss = null
    this.status = { running: false, port: 0, urls: [], clients: 0 }
  }

  broadcast(event: string, payload: unknown): void {
    if (!this.wss) return
    const msg = JSON.stringify({ event, payload })
    for (const c of this.wss.clients) if (c.readyState === WebSocket.OPEN) c.send(msg)
  }

  private onSocket(ws: WebSocket) {
    let authed = !this.opts.getPin()
    ws.on('message', async (raw) => {
      let m: { id?: number; method?: string; args?: unknown[]; pin?: string }
      try { m = JSON.parse(raw.toString()) } catch { return }
      const reply = (r: object) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ id: m.id, ...r }))
      if (m.method === 'lan.auth') {
        authed = !this.opts.getPin() || m.pin === this.opts.getPin()
        reply(authed ? { ok: true, data: true } : { ok: false, error: 'Wrong PIN.' })
        return
      }
      if (m.method === 'lan.whoami') { reply({ ok: true, data: { needsPin: !!this.opts.getPin(), authed } }); return }
      const method = m.method ?? ''
      if (!READ.has(method) && !WRITE.has(method)) { reply({ ok: false, error: 'Not available over the network.' }); return }
      if (WRITE.has(method) && !authed) { reply({ ok: false, error: 'Enter the PIN to control the screen.' }); return }
      reply(await this.opts.call(method, Array.isArray(m.args) ? m.args : []))
    })
  }

  /** Theme pictures and videos, with HTTP range support so background videos loop in OBS. */
  private async serveMedia(req: IncomingMessage, res: ServerResponse) {
  const name = basename(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname))
  const file = join(this.opts.mediaDir, name)
  try {
    const { size } = await stat(file)
    const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream'
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '')
    if (m) {
      const start = m[1] ? Number(m[1]) : 0
      const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 })
      createReadStream(file, { start, end }).pipe(res)
    } else {
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' })
      createReadStream(file).pipe(res)
    }
  } catch {
    res.writeHead(404).end()
  }
  }

  private async serve(req: IncomingMessage, res: ServerResponse) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return }
    // theme pictures and videos (only files the app copied into its media folder)
    if (req.url?.startsWith('/media/')) { await this.serveMedia(req, res); return }
    // in development the renderer comes from the Vite dev server
    if (this.opts.devUrl) {
      const target = new URL(req.url ?? '/', this.opts.devUrl)
      const p = httpRequest(target, { method: req.method, headers: { ...req.headers, host: target.host } }, (r) => {
        res.writeHead(r.statusCode ?? 502, r.headers)
        r.pipe(res)
      })
      p.on('error', () => res.writeHead(502).end('Dev server not reachable'))
      p.end()
      return
    }
    const urlPath = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)
    const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
    const file = normalize(join(this.opts.rendererDir, rel))
    if (!file.startsWith(normalize(this.opts.rendererDir + sep))) { res.writeHead(403).end(); return }
    try {
      const body = await readFile(file)
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': rel === 'index.html' ? 'no-cache' : 'max-age=3600' })
      res.end(req.method === 'HEAD' ? undefined : body)
    } catch {
      res.writeHead(404).end('Not found')
    }
  }
}

export function lanUrls(port: number): string[] {
  const ips: string[] = []
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) ips.push(a.address)
  }
  return [`http://localhost:${port}`, ...pickLanAddresses(ips).map((ip) => `http://${ip}:${port}`)]
}

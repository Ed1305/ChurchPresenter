// Checks for the local network server (phone remote, stage tablets, OBS overlay).
// Kept apart from lan.ts so they can be unit-tested without opening a port.
import { timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'

/** Compares two PINs in constant time, so the time an answer takes says nothing about the PIN. */
export function pinMatches(given: unknown, pin: string): boolean {
  if (typeof given !== 'string') return false
  const a = Buffer.from(given, 'utf8')
  const b = Buffer.from(pin, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Wrong-PIN limit per device address: after `max` wrong PINs within `windowMs`, that address
 * must wait `lockMs` before it may try again. A right PIN clears its count.
 */
export class PinGuard {
  private seen = new Map<string, { fails: number; since: number; until: number }>()
  constructor(private max = 5, private windowMs = 10 * 60_000, private lockMs = 5 * 60_000, private now: () => number = Date.now) {}

  /** Milliseconds this address still has to wait, or 0 when it may try. */
  blockedFor(addr: string): number {
    const e = this.seen.get(addr)
    return e ? Math.max(0, e.until - this.now()) : 0
  }

  fail(addr: string): void {
    const t = this.now()
    let e = this.seen.get(addr)
    if (!e || t - e.since > this.windowMs) e = { fails: 0, since: t, until: 0 }
    e.fails++
    if (e.fails >= this.max) { e.until = t + this.lockMs; e.fails = 0; e.since = t }
    this.seen.set(addr, e)
    if (this.seen.size > 1000) this.prune(t)
  }

  succeed(addr: string): void { this.seen.delete(addr) }

  private prune(t: number) {
    for (const [k, e] of this.seen) if (e.until <= t && t - e.since > this.windowMs) this.seen.delete(k)
  }
}

/** The host part of a Host header, without the port, in lower case ("[::1]:4316" -> "::1"). */
function hostOnly(host: string): string {
  const h = host.trim().toLowerCase()
  if (h.startsWith('[')) return h.slice(1, h.indexOf(']') > 0 ? h.indexOf(']') : undefined)
  return h.replace(/:\d+$/, '')
}

/**
 * True when a request was addressed to this PC by IP address, as localhost, or by the PC's own
 * name ("CHURCH-PC", "church-pc.local", "church-pc.lan"). A web page that points its own domain
 * name at the church network ("DNS rebinding") is turned away.
 */
export function isAllowedLanHost(host: string | undefined, pcName: string): boolean {
  if (!host) return false
  const h = hostOnly(host)
  if (!h) return false
  if (isIP(h)) return true
  if (h === 'localhost' || h.endsWith('.localhost')) return true
  const name = pcName.trim().toLowerCase()
  if (!name) return false
  return h === name || LOCAL_SUFFIXES.some((sfx) => h === `${name}.${sfx}`)
}
/** Names that home and church routers give to PCs on the local network. */
const LOCAL_SUFFIXES = ['local', 'lan', 'home', 'localdomain', 'home.arpa', 'internal', 'domain', 'router']

/**
 * True when a WebSocket was opened by a page this server served (same address and port), or by
 * a program that is not a web browser (no Origin header). Stops another website open on a phone
 * or on this PC from controlling the screen (cross-site request forgery).
 */
export function isSameOriginRequest(origin: string | undefined, host: string | undefined): boolean {
  if (origin === undefined) return true
  if (!host) return false
  try {
    const o = new URL(origin)
    if (o.protocol !== 'http:' && o.protocol !== 'https:') return false
    return o.host.toLowerCase() === host.trim().toLowerCase()
  } catch {
    return false
  }
}

/** Settings as other devices see them: the remote PIN is never sent over the network. */
export function redactSettings<T>(s: T): T {
  if (!s || typeof s !== 'object' || !('lan' in s)) return s
  const lan = (s as any).lan
  if (!lan || typeof lan !== 'object') return s
  return { ...s, lan: { ...lan, pin: '' } }
}

/** A byte range from a Range header, or null when it can't be served from a file of `size` bytes. */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | 'none' | null {
  if (!header) return 'none'
  const m = /^bytes=(\d*)-(\d*)/.exec(header.trim())
  if (!m) return 'none'
  if ((!m[1] && !m[2]) || size <= 0) return null
  let start: number, end: number
  if (!m[1]) { // "bytes=-500": the last 500 bytes
    start = Math.max(0, size - Number(m[2]))
    end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) return null
  return { start, end }
}

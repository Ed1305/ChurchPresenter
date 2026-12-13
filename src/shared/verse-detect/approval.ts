// Operator approval and detection history: the small rules behind the Listen panel.
// Nothing detected goes on the projector by itself; the operator approves it with a click
// or the L key. Kept free of React and Electron so it can be unit-tested.
import type { DetectMode } from '../types'
import type { ScriptureRef } from './parse'
import type { SpeechLang } from './detector'

export const DETECT_MODES: DetectMode[] = ['suggest', 'auto-preview']

/**
 * Older settings could say "auto-live" (go live after 2 seconds). That mode is gone: a saved
 * "auto-live" now loads the verse into Preview and waits for the operator.
 */
export function normalizeDetectMode(mode: unknown): DetectMode {
  return mode === 'suggest' ? 'suggest' : 'auto-preview'
}

export type CardStatus = 'new' | 'previewed' | 'live' | 'added' | 'dismissed'

/** Still waiting for the operator: not live, not added to the service, not dismissed. */
export const isAwaiting = (status: CardStatus) => status === 'new' || status === 'previewed'

/**
 * The verse the approval box shows (and the L key sends live): the newest detection, while it
 * is still waiting. Once the newest one is approved or dismissed, nothing is waiting, so an
 * older verse never jumps back into the box. Cards are newest first, as the store keeps them.
 */
export function awaitingApproval<T extends { status: CardStatus }>(cards: readonly T[]): T | null {
  const top = cards[0]
  return top && isAwaiting(top.status) ? top : null
}

/** Below this, the approval box asks the operator to check the verse before approving it. */
export const SURE_CONFIDENCE = 0.85

export function confidenceLevel(confidence: number): 'sure' | 'check' {
  return confidence >= SURE_CONFIDENCE ? 'sure' : 'check'
}

// ---------- history ----------

export type HistoryAction = 'none' | 'previewed' | 'live' | 'added' | 'dismissed'

/** One row of the detections table, as the history panel reads it. */
export interface DetectionHistoryRow extends ScriptureRef {
  id: string
  serviceId: string | null
  language: SpeechLang
  phrase: string
  confidence: number
  action: HistoryAction
  /** ISO time */
  detectedAt: string
}

export interface HistoryDay<T> { day: string; rows: T[] }

/** Local calendar day (YYYY-MM-DD) of an ISO time. */
export function localDay(iso: string): string {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Groups rows (already newest first) by local day, keeping their order. */
export function groupByDay<T extends { detectedAt: string }>(rows: readonly T[]): HistoryDay<T>[] {
  const out: HistoryDay<T>[] = []
  for (const r of rows) {
    const day = localDay(r.detectedAt)
    const last = out[out.length - 1]
    if (last && last.day === day) last.rows.push(r)
    else out.push({ day, rows: [r] })
  }
  return out
}

/** "Today", "Yesterday" or a short date, for a day heading. */
export function dayHeading(day: string, now = new Date()): string {
  const today = localDay(now.toISOString())
  const y = new Date(now); y.setDate(y.getDate() - 1)
  if (day === today) return 'Today'
  if (day === localDay(y.toISOString())) return 'Yesterday'
  const [yy, mm, dd] = day.split('-').map(Number)
  return new Date(yy, mm - 1, dd).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

export const HISTORY_ACTION_LABEL: Record<HistoryAction, string> = {
  none: '', previewed: 'Previewed', live: 'Was live', added: 'Added', dismissed: 'Dismissed'
}

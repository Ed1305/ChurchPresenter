import { describe, expect, it } from 'vitest'
import {
  awaitingApproval, confidenceLevel, dayHeading, DETECT_MODES, groupByDay, isAwaiting, localDay, normalizeDetectMode, type CardStatus
} from '../verse-detect/approval'

const card = (id: string, status: CardStatus) => ({ id, status })

describe('operator approval', () => {
  it('offers no mode that goes live by itself', () => {
    expect(DETECT_MODES).toEqual(['suggest', 'auto-preview'])
    expect(DETECT_MODES as string[]).not.toContain('auto-live')
  })

  it('turns an old "auto-live" setting into "auto-preview"', () => {
    expect(normalizeDetectMode('auto-live')).toBe('auto-preview')
    expect(normalizeDetectMode('auto-preview')).toBe('auto-preview')
    expect(normalizeDetectMode('suggest')).toBe('suggest')
    expect(normalizeDetectMode(undefined)).toBe('auto-preview')
    expect(normalizeDetectMode('nonsense')).toBe('auto-preview')
  })

  it('holds the newest detection while it is new or only in preview', () => {
    expect(awaitingApproval([card('b', 'new'), card('a', 'new')])?.id).toBe('b')
    expect(awaitingApproval([card('b', 'previewed'), card('a', 'new')])?.id).toBe('b')
  })

  it('stops waiting once the newest one is live, added or dismissed, without falling back to older ones', () => {
    for (const s of ['live', 'added', 'dismissed'] as CardStatus[]) {
      expect(awaitingApproval([card('b', s), card('a', 'new')])).toBeNull()
      expect(isAwaiting(s)).toBe(false)
    }
    expect(awaitingApproval([])).toBeNull()
  })

  it('asks the operator to check matches below 85%', () => {
    expect(confidenceLevel(0.95)).toBe('sure')
    expect(confidenceLevel(0.85)).toBe('sure')
    expect(confidenceLevel(0.84)).toBe('check')
    expect(confidenceLevel(0.7)).toBe('check')
  })
})

describe('detection history', () => {
  const at = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h, 30).toISOString()

  it('groups rows by local day and keeps their order', () => {
    const rows = [
      { id: '3', detectedAt: at(2026, 12, 13, 11) },
      { id: '2', detectedAt: at(2026, 12, 13, 9) },
      { id: '1', detectedAt: at(2026, 12, 6, 10) }
    ]
    const g = groupByDay(rows)
    expect(g.map((x) => x.day)).toEqual(['2026-12-13', '2026-12-06'])
    expect(g[0].rows.map((r) => r.id)).toEqual(['3', '2'])
    expect(g[1].rows.map((r) => r.id)).toEqual(['1'])
    expect(groupByDay([])).toEqual([])
  })

  it('names today and yesterday', () => {
    const now = new Date(2026, 11, 13, 12)
    expect(dayHeading(localDay(now.toISOString()), now)).toBe('Today')
    expect(dayHeading('2026-12-12', now)).toBe('Yesterday')
    expect(dayHeading('2026-12-06', now)).not.toMatch(/Today|Yesterday/)
  })
})

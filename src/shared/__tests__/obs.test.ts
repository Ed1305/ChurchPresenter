import { describe, expect, it } from 'vitest'
import { obsAddress, obsSceneForLive } from '../obs'
import { bibleForLanguagePatch } from '../verse-detect/pair'

const on = { switchOnLive: true, scene: 'Scripture', switchFor: 'bible' as const }

describe('OBS switch on Go Live', () => {
  it('switches for Bible passages only by default', () => {
    expect(obsSceneForLive('bible', on)).toBe('Scripture')
    expect(obsSceneForLive('song', on)).toBeNull()
    expect(obsSceneForLive('image', on)).toBeNull()
  })
  it('switches for everything when asked', () => {
    expect(obsSceneForLive('song', { ...on, switchFor: 'all' })).toBe('Scripture')
  })
  it('does nothing when off or without a scene', () => {
    expect(obsSceneForLive('bible', { ...on, switchOnLive: false })).toBeNull()
    expect(obsSceneForLive('bible', { ...on, scene: '  ' })).toBeNull()
  })
  it('builds the websocket address', () => {
    expect(obsAddress('127.0.0.1', 4455)).toBe('ws://127.0.0.1:4455')
    expect(obsAddress('', 4455)).toBe('ws://127.0.0.1:4455')
    expect(obsAddress('192.168.0.20:4460', 4455)).toBe('ws://192.168.0.20:4460')
    expect(obsAddress('ws://obs-pc:4455', 1)).toBe('ws://obs-pc:4455')
    expect(obsAddress('localhost', 0)).toBe('ws://localhost:4455')
  })
})

describe('use a new Bible for its language', () => {
  const bibles = [{ id: 'lsg', language: 'fr' as const }, { id: 'bsb', language: 'en' as const }, { id: 'niv', language: 'en' as const }]
  const s = { defaultBibleId: 'lsg', secondBibleId: 'bsb', detect: { bibleEn: 'bsb', bibleFr: 'lsg' } as any }
  it('replaces the English line and detection, keeps French on top', () => {
    const p = bibleForLanguagePatch(s, bibles, bibles[2])
    expect(p.defaultBibleId).toBeUndefined()
    expect(p.secondBibleId).toBe('niv')
    expect(p.detect!.bibleEn).toBe('niv')
    expect(p.detect!.bibleFr).toBe('lsg')
  })
  it('fills an empty second version', () => {
    const p = bibleForLanguagePatch({ ...s, secondBibleId: null }, bibles, bibles[2])
    expect(p.secondBibleId).toBe('niv')
  })
  it('replaces an English main version', () => {
    const p = bibleForLanguagePatch({ ...s, defaultBibleId: 'bsb', secondBibleId: 'lsg' }, bibles, bibles[2])
    expect(p.defaultBibleId).toBe('niv')
    expect(p.secondBibleId).toBeUndefined()
  })
  it('ignores a Bible in another language', () => {
    expect(bibleForLanguagePatch(s, bibles, { id: 'x', language: 'other' })).toEqual({})
  })
})

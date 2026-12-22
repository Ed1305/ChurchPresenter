import { describe, expect, it } from 'vitest'
import { isAllowedLanHost, isSameOriginRequest, parseRange, PinGuard, pinMatches, redactSettings } from './lan-guard'

describe('pinMatches', () => {
  it('accepts only the exact PIN', () => {
    expect(pinMatches('1234', '1234')).toBe(true)
    expect(pinMatches('1235', '1234')).toBe(false)
    expect(pinMatches('12345', '1234')).toBe(false)
    expect(pinMatches(1234, '1234')).toBe(false)
    expect(pinMatches(undefined, '1234')).toBe(false)
  })
})

describe('PinGuard', () => {
  it('locks an address after five wrong PINs, then lets it try again', () => {
    let t = 0
    const g = new PinGuard(5, 10 * 60_000, 5 * 60_000, () => t)
    for (let i = 0; i < 4; i++) g.fail('10.0.0.5')
    expect(g.blockedFor('10.0.0.5')).toBe(0)
    g.fail('10.0.0.5')
    expect(g.blockedFor('10.0.0.5')).toBe(5 * 60_000)
    expect(g.blockedFor('10.0.0.6')).toBe(0)
    t += 5 * 60_000
    expect(g.blockedFor('10.0.0.5')).toBe(0)
  })
  it('forgets wrong PINs after a right one or after the window', () => {
    let t = 0
    const g = new PinGuard(3, 1000, 5000, () => t)
    g.fail('a'); g.fail('a'); g.succeed('a'); g.fail('a')
    expect(g.blockedFor('a')).toBe(0)
    g.fail('b'); g.fail('b'); t = 2000; g.fail('b')
    expect(g.blockedFor('b')).toBe(0)
  })
})

describe('isAllowedLanHost', () => {
  it('accepts addresses, localhost and the PC name', () => {
    expect(isAllowedLanHost('192.168.1.5:4316', 'CHURCH-PC')).toBe(true)
    expect(isAllowedLanHost('localhost:4316', 'CHURCH-PC')).toBe(true)
    expect(isAllowedLanHost('[::1]:4316', 'CHURCH-PC')).toBe(true)
    expect(isAllowedLanHost('church-pc:4316', 'CHURCH-PC')).toBe(true)
    expect(isAllowedLanHost('church-pc.local:4316', 'CHURCH-PC')).toBe(true)
  })
  it('turns away other names', () => {
    expect(isAllowedLanHost('evil.example.com:4316', 'CHURCH-PC')).toBe(false)
    expect(isAllowedLanHost('church-pc.evil.com:4316', 'CHURCH-PC')).toBe(false)
    expect(isAllowedLanHost(undefined, 'CHURCH-PC')).toBe(false)
  })
})

describe('isSameOriginRequest', () => {
  it('accepts pages this server served and non-browser programs', () => {
    expect(isSameOriginRequest('http://192.168.1.5:4316', '192.168.1.5:4316')).toBe(true)
    expect(isSameOriginRequest(undefined, '192.168.1.5:4316')).toBe(true)
  })
  it('turns away other websites', () => {
    expect(isSameOriginRequest('https://evil.example.com', '192.168.1.5:4316')).toBe(false)
    expect(isSameOriginRequest('http://192.168.1.5:8080', '192.168.1.5:4316')).toBe(false)
    expect(isSameOriginRequest('null', '192.168.1.5:4316')).toBe(false)
  })
})

describe('redactSettings', () => {
  it('blanks the remote PIN and leaves the rest', () => {
    const s = { globalThemeId: 't', lan: { enabled: true, port: 4316, pin: '4321' } }
    expect(redactSettings(s)).toEqual({ globalThemeId: 't', lan: { enabled: true, port: 4316, pin: '' } })
    expect(s.lan.pin).toBe('4321')
    expect(redactSettings(null)).toBe(null)
  })
})

describe('parseRange', () => {
  it('reads ranges a video player sends', () => {
    expect(parseRange(undefined, 100)).toBe('none')
    expect(parseRange('bytes=0-', 100)).toEqual({ start: 0, end: 99 })
    expect(parseRange('bytes=10-19', 100)).toEqual({ start: 10, end: 19 })
    expect(parseRange('bytes=50-500', 100)).toEqual({ start: 50, end: 99 })
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 })
  })
  it('refuses ranges outside the file', () => {
    expect(parseRange('bytes=200-', 100)).toBe(null)
    expect(parseRange('bytes=20-10', 100)).toBe(null)
    expect(parseRange('bytes=-', 100)).toBe(null)
  })
})

import { describe, expect, it } from 'vitest'
import { isLinkLocal, pickLanAddresses } from '../net'

describe('pickLanAddresses', () => {
  it('hides a 169.254 address when the PC also has a router address', () => {
    expect(pickLanAddresses(['169.254.83.107', '192.168.0.215'])).toEqual(['192.168.0.215'])
  })
  it('keeps a 169.254 address when it is the only one', () => {
    expect(pickLanAddresses(['169.254.83.107'])).toEqual(['169.254.83.107'])
  })
  it('puts router (private) addresses before others and drops duplicates', () => {
    expect(pickLanAddresses(['100.64.1.2', '10.0.0.5', '10.0.0.5', '172.20.1.1'])).toEqual(['10.0.0.5', '172.20.1.1', '100.64.1.2'])
  })
  it('knows a link-local address', () => {
    expect(isLinkLocal('169.254.1.1')).toBe(true)
    expect(isLinkLocal('192.168.1.1')).toBe(false)
  })
})

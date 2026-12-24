import { describe, expect, it } from 'vitest'

import { isValidPasskeyDomain } from '../../../../src/floor/auth/network'

describe('auth: network boundary', () => {
  describe('isValidPasskeyDomain', () => {
    it('accepts a public https origin', () => {
      expect(isValidPasskeyDomain('https://example.com')).toBe(true)
    })

    it('rejects http origins', () => {
      expect(isValidPasskeyDomain('http://example.com')).toBe(false)
    })

    it('rejects localhost and loopback addresses', () => {
      expect(isValidPasskeyDomain('https://localhost')).toBe(false)
      expect(isValidPasskeyDomain('https://127.0.0.1')).toBe(false)
      expect(isValidPasskeyDomain('https://[::1]')).toBe(false)
    })

    it('rejects private IPv4 ranges', () => {
      expect(isValidPasskeyDomain('https://10.0.0.1')).toBe(false)
      expect(isValidPasskeyDomain('https://192.168.1.1')).toBe(false)
    })

    it('rejects malformed input', () => {
      expect(isValidPasskeyDomain('not-a-url')).toBe(false)
      expect(isValidPasskeyDomain('')).toBe(false)
    })
  })
})

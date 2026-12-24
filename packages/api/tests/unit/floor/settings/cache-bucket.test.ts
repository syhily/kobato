import { describe, expect, it } from 'vitest'

import {
  CACHE_PREFIX_PATTERN,
  MAX_CACHE_TTL_SECONDS,
  MIN_CACHE_TTL_SECONDS,
  PROTECTED_CACHE_PREFIXES,
  RESERVED_CACHE_BUCKETS,
  RESERVED_CACHE_PREFIXES,
} from '../../../../src/floor/settings/cache-bucket'
import { FIXED_CACHE_PREFIXES } from '../../../../src/floor/settings/cache-registry'

describe('settings/cache-bucket — the cache vocabulary', () => {
  it('accepts the letters, digits, hyphen and underscore a bucket prefix may carry', () => {
    expect(CACHE_PREFIX_PATTERN.test('og:')).toBe(true)
    expect(CACHE_PREFIX_PATTERN.test('search-result:')).toBe(true)
    expect(CACHE_PREFIX_PATTERN.test('my_prefix:')).toBe(true)
    expect(CACHE_PREFIX_PATTERN.test('OG:')).toBe(true)
  })

  it('rejects shapes without the trailing colon or with characters outside the alphabet', () => {
    expect(CACHE_PREFIX_PATTERN.test('og')).toBe(false)
    expect(CACHE_PREFIX_PATTERN.test(':og')).toBe(false)
    expect(CACHE_PREFIX_PATTERN.test('og:x')).toBe(false)
    expect(CACHE_PREFIX_PATTERN.test('og: x')).toBe(false)
    expect(CACHE_PREFIX_PATTERN.test('og cache:')).toBe(false)
    expect(CACHE_PREFIX_PATTERN.test('')).toBe(false)
  })

  it('keeps the TTL bounds the cache settings UI reads as one hour and thirty days', () => {
    expect(MIN_CACHE_TTL_SECONDS).toBe(60 * 60)
    expect(MAX_CACHE_TTL_SECONDS).toBe(60 * 60 * 24 * 30)
  })

  it('carries each reserved bucket prefix in the reserved-prefix list, with avatar-status as the explicit extra', () => {
    expect(RESERVED_CACHE_PREFIXES).toEqual(['session:', 'rate-limit:', 'avatar-status:'])
    for (const bucket of RESERVED_CACHE_BUCKETS) {
      expect(RESERVED_CACHE_PREFIXES).toContain(bucket.prefix)
    }
  })

  it('protects the reserved prefixes and every fixed bucket prefix', () => {
    expect(PROTECTED_CACHE_PREFIXES.slice(0, RESERVED_CACHE_PREFIXES.length)).toEqual(RESERVED_CACHE_PREFIXES)
    expect(PROTECTED_CACHE_PREFIXES).toHaveLength(RESERVED_CACHE_PREFIXES.length + FIXED_CACHE_PREFIXES.length)
    expect(PROTECTED_CACHE_PREFIXES).toContain('feed:xml:')
    expect(PROTECTED_CACHE_PREFIXES).toContain('image-variant:')
    for (const prefix of FIXED_CACHE_PREFIXES) {
      expect(PROTECTED_CACHE_PREFIXES).toContain(prefix)
    }
  })
})

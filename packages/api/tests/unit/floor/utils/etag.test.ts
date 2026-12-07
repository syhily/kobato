import { etagHeaderMatches } from '@kobato/api/floor/utils/etag'
import { describe, expect, it } from 'vitest'

const TAG = '"0a1b2c3d4e5f6071"'

describe('api/floor/utils/etag — etagHeaderMatches', () => {
  it('matches an exact tag and a comma-separated list', () => {
    expect(etagHeaderMatches(TAG, TAG)).toBe(true)
    expect(etagHeaderMatches(`"other", ${TAG}`, TAG)).toBe(true)
    expect(etagHeaderMatches('"other"', TAG)).toBe(false)
    expect(etagHeaderMatches(null, TAG)).toBe(false)
    expect(etagHeaderMatches(undefined, TAG)).toBe(false)
    expect(etagHeaderMatches('', TAG)).toBe(false)
  })

  it('accepts the wildcard and performs the weak comparison RFC 9110 specifies', () => {
    expect(etagHeaderMatches('*', TAG)).toBe(true)
    expect(etagHeaderMatches(`W/${TAG}`, TAG)).toBe(true)
    expect(etagHeaderMatches(TAG, `W/${TAG}`)).toBe(true)
  })
})

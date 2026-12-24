import { describe, expect, it } from 'vitest'

import { contentEtag, etagHeaderMatches } from '../../../../src/floor/utils/etag'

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

describe('api/floor/utils/etag — contentEtag', () => {
  it('is a strong tag over the exact bytes and is stable for the same bytes', async () => {
    const tag = await contentEtag('<rss>same</rss>')
    expect(tag).toMatch(/^"[0-9a-f]{32}"$/)
    expect(await contentEtag('<rss>same</rss>')).toBe(tag)
    expect(await contentEtag(new TextEncoder().encode('<rss>same</rss>'))).toBe(tag)
    expect(await contentEtag('<rss>other</rss>')).not.toBe(tag)
  })

  it('hashes the exact bytes of a pooled subarray, not the whole backing buffer', async () => {
    const tag = await contentEtag('<rss>same</rss>')
    const bytes = new TextEncoder().encode('<rss>same</rss>')
    const pooled = new Uint8Array(7 + bytes.byteLength)
    pooled.set(bytes, 7)
    expect(await contentEtag(pooled.subarray(7))).toBe(tag)
  })
})

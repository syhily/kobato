import { describe, expect, it } from 'vitest'

import { notModifiedVerdict, contentEtag, etagHeaderMatches } from '../../../../src/floor/utils/etag'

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

const ETAG = '"0a1b2c3d4e5f6071"'
const OTHER_ETAG = '"7c1d0e9a4b8f2356"'
const REPRESENTATION = {
  contentType: 'application/xml; charset=utf-8',
  cacheControl: 'public, no-cache',
  contentLanguage: 'zh-CN',
}

describe('notModifiedVerdict — the conditional resource read verdict', () => {
  it('an exact If-None-Match yields the not-modified representation carrying the full profile', () => {
    expect(notModifiedVerdict(ETAG, ETAG, REPRESENTATION)).toEqual({
      kind: 'not-modified',
      etag: ETAG,
      contentType: REPRESENTATION.contentType,
      cacheControl: REPRESENTATION.cacheControl,
      contentLanguage: REPRESENTATION.contentLanguage,
    })
  })

  it('a matching verdict forwards vary when the wire representation varies', () => {
    expect(notModifiedVerdict(ETAG, ETAG, { ...REPRESENTATION, vary: 'Accept' })).toEqual({
      kind: 'not-modified',
      etag: ETAG,
      contentType: REPRESENTATION.contentType,
      cacheControl: REPRESENTATION.cacheControl,
      contentLanguage: REPRESENTATION.contentLanguage,
      vary: 'Accept',
    })
  })

  it('a representation without vary answers without a vary key', () => {
    const verdict = notModifiedVerdict(ETAG, ETAG, REPRESENTATION)
    expect(verdict).not.toBeNull()
    expect(verdict !== null && 'vary' in verdict).toBe(false)
  })

  it('a weak tag, a validator list and the wildcard all match', () => {
    expect(notModifiedVerdict(`W/${ETAG}`, ETAG, REPRESENTATION)?.kind).toBe('not-modified')
    expect(notModifiedVerdict(`"other", ${ETAG}`, ETAG, REPRESENTATION)?.kind).toBe('not-modified')
    expect(notModifiedVerdict('*', ETAG, REPRESENTATION)?.kind).toBe('not-modified')
  })

  it('a missing or different If-None-Match yields null', () => {
    expect(notModifiedVerdict(undefined, ETAG, REPRESENTATION)).toBeNull()
    expect(notModifiedVerdict(null, ETAG, REPRESENTATION)).toBeNull()
    expect(notModifiedVerdict(OTHER_ETAG, ETAG, REPRESENTATION)).toBeNull()
  })
})

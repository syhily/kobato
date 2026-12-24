import { describe, expect, it } from 'vitest'

import { notModifiedVerdict } from '../../../../src/floor/utils/resource-verdict'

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

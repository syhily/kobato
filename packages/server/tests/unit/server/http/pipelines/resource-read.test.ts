import type { ResourceRepresentation } from '@kobato/api/contracts/primitives'

import { describe, expect, it, vi } from 'vitest'

import { resourceAnswer } from '../../../../../src/http/pipelines/resource-read'

const ETAG = '"0a1b2c3d4e5f6071"'
const OTHER_ETAG = '"7c1d0e9a4b8f2356"'
const PROFILE: ResourceRepresentation = {
  contentType: 'application/xml; charset=utf-8',
  cacheControl: 'public, no-cache',
  contentLanguage: 'zh-CN',
}

describe('resource read runner — not-modified verdict', () => {
  it('an exact If-None-Match yields the not-modified answer carrying the profile', () => {
    const verdict = resourceAnswer({ ifNoneMatch: ETAG, etag: ETAG, body: () => 'payload' }, PROFILE)

    expect(verdict).toEqual({
      kind: 'not-modified',
      etag: ETAG,
      contentType: PROFILE.contentType,
      cacheControl: PROFILE.cacheControl,
      contentLanguage: PROFILE.contentLanguage,
    })
  })

  it('a weak tag, a list of validators and the wildcard all yield not-modified', () => {
    expect(resourceAnswer({ ifNoneMatch: `W/${ETAG}`, etag: ETAG, body: () => 'payload' }, PROFILE).kind).toBe(
      'not-modified',
    )
    expect(resourceAnswer({ ifNoneMatch: `"other", ${ETAG}`, etag: ETAG, body: () => 'payload' }, PROFILE).kind).toBe(
      'not-modified',
    )
    expect(resourceAnswer({ ifNoneMatch: '*', etag: ETAG, body: () => 'payload' }, PROFILE).kind).toBe('not-modified')
  })

  it('the body thunk is not called on not-modified', () => {
    const body = vi.fn(() => 'payload')

    resourceAnswer({ ifNoneMatch: ETAG, etag: ETAG, body }, PROFILE)

    expect(body).not.toHaveBeenCalled()
  })

  it('vary passes through to the not-modified answer', () => {
    const verdict = resourceAnswer(
      { ifNoneMatch: ETAG, etag: ETAG, body: () => 'payload' },
      {
        ...PROFILE,
        vary: 'Accept',
      },
    )

    expect(verdict).toMatchObject({ kind: 'not-modified', vary: 'Accept' })
  })
})

describe('resource read runner — ok verdict', () => {
  it('a missing or different If-None-Match yields the ok answer with the thunk called exactly once', () => {
    const missingBody = vi.fn(() => 'payload')
    const differentBody = vi.fn(() => 'payload')

    const missing = resourceAnswer({ ifNoneMatch: undefined, etag: ETAG, body: missingBody }, PROFILE)
    const different = resourceAnswer({ ifNoneMatch: OTHER_ETAG, etag: ETAG, body: differentBody }, PROFILE)

    expect(missing).toEqual({
      kind: 'ok',
      body: 'payload',
      etag: ETAG,
      contentType: PROFILE.contentType,
      cacheControl: PROFILE.cacheControl,
      contentLanguage: PROFILE.contentLanguage,
    })
    expect(different.kind).toBe('ok')
    expect(missingBody).toHaveBeenCalledTimes(1)
    expect(differentBody).toHaveBeenCalledTimes(1)
  })

  it('vary passes through to the ok answer', () => {
    const verdict = resourceAnswer(
      { ifNoneMatch: undefined, etag: ETAG, body: () => 'payload' },
      {
        ...PROFILE,
        vary: 'Accept',
      },
    )

    expect(verdict).toMatchObject({ kind: 'ok', vary: 'Accept' })
  })
})

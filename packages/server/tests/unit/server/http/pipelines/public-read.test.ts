import type { ContentRedirectSignal } from '@kobato/api/floor/catalog/content-signals'
import type { EntityTarget } from '@kobato/db/sqlite/target'

import { servePublicRead } from '@kobato/server/http/pipelines/public-read'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const trackPageView = vi.fn(() => null)

const ETAG = 'W/"a3f19c0d5b2e4f87"'
const OTHER_ETAG = 'W/"7c1d0e9a4b8f2356"'

function redirect(): ContentRedirectSignal {
  return { kind: 'redirect', to: '/posts/moved', status: 302 }
}

beforeEach(() => {
  trackPageView.mockClear()
})

describe('public read runner', () => {
  it('passes a redirect signal through untouched and records no page view or etag header', async () => {
    const context = makePublicCtx()
    const signal = redirect()

    const verdict = await servePublicRead(context, ETAG, () => Promise.resolve(signal), trackPageView)

    expect(verdict).toBe(signal)
    expect(context.responseHeaders.get('ETag')).toBeNull()
    expect(trackPageView).not.toHaveBeenCalled()
  })

  it('sets the ETag response header and answers not-modified on a matching If-None-Match without a page view', async () => {
    const context = makePublicCtx()
    const load = vi.fn(() => Promise.resolve({ etag: ETAG, target: null, payload: 'listing' }))

    const verdict = await servePublicRead(context, ETAG, load, trackPageView)

    expect(verdict).toEqual({ kind: 'not-modified', etag: ETAG })
    expect(context.responseHeaders.get('ETag')).toBe(ETAG)
    expect(load).toHaveBeenCalledTimes(1)
    expect(trackPageView).not.toHaveBeenCalled()
  })

  it('honours the If-None-Match HTTP request header ahead of the legacy body field', async () => {
    const context = makePublicCtx({ headers: { 'If-None-Match': ETAG } })

    const verdict = await servePublicRead(
      context,
      OTHER_ETAG,
      () => Promise.resolve({ etag: ETAG, target: null, payload: 'listing' }),
      trackPageView,
    )

    expect(verdict).toEqual({ kind: 'not-modified', etag: ETAG })
    expect(trackPageView).not.toHaveBeenCalled()
  })

  it('serves the bare DTO and sets ETag for a non-matching If-None-Match', async () => {
    const context = makePublicCtx()

    const verdict = await servePublicRead(
      context,
      OTHER_ETAG,
      () => Promise.resolve({ etag: ETAG, target: null, payload: 'body-html-resolved' }),
      trackPageView,
    )

    expect(verdict).toBe('body-html-resolved')
    expect(context.responseHeaders.get('ETag')).toBe(ETAG)
  })

  it('a served read records exactly one page view with the read target and shared options', async () => {
    const context = makePublicCtx({ clientAddress: '203.0.113.9' })
    const target: EntityTarget = { type: 'post', ownerId: 7 }

    const verdict = await servePublicRead(
      context,
      OTHER_ETAG,
      () => Promise.resolve({ etag: ETAG, target, payload: 'body-html-resolved' }),
      trackPageView,
    )

    expect(verdict).toBe('body-html-resolved')
    expect(trackPageView).toHaveBeenCalledTimes(1)
    expect(trackPageView).toHaveBeenCalledWith(context.requestFacts, target, {
      settings: context.settings,
      isAdmin: false,
      clientAddress: '203.0.113.9',
    })
  })

  it('an admin viewer is tracked with isAdmin in the shared options', async () => {
    const context = makeAuthedCtx({ role: 'admin', clientAddress: '198.51.100.4' })

    await servePublicRead(
      context,
      OTHER_ETAG,
      () => Promise.resolve({ etag: ETAG, target: null, payload: 'listing' }),
      trackPageView,
    )

    expect(trackPageView).toHaveBeenCalledWith(context.requestFacts, null, {
      settings: context.settings,
      isAdmin: true,
      clientAddress: '198.51.100.4',
    })
  })

  it('a null etag is always served without an ETag header, even against a catch-all If-None-Match', async () => {
    const context = makePublicCtx()

    const verdict = await servePublicRead(
      context,
      '*',
      () => Promise.resolve({ etag: null, target: null, payload: 'payload' }),
      trackPageView,
    )

    expect(verdict).toBe('payload')
    expect(context.responseHeaders.get('ETag')).toBeNull()
    expect(trackPageView).toHaveBeenCalledWith(context.requestFacts, null, {
      settings: context.settings,
      isAdmin: false,
      clientAddress: context.clientAddress,
    })
  })
})

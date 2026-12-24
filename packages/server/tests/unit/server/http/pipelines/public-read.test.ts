import type { ContentRedirectSignal } from '@kobato/api/contracts/public/content'
import type { EntityTarget } from '@kobato/db/sqlite/target'
import type { PublicRead } from '@kobato/server/http/pipelines/public-read'

import { servePublicDetailRead, servePublicRead } from '@kobato/server/http/pipelines/public-read'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const trackPageView = vi
  .spyOn(await import('@kobato/server/domains/analytics/track'), 'trackPageView')
  .mockImplementation(() => null)

const ETAG = 'W/"a3f19c0d5b2e4f87"'
const OTHER_ETAG = 'W/"7c1d0e9a4b8f2356"'

function redirect(): ContentRedirectSignal {
  return { kind: 'redirect', to: '/posts/moved', status: 302 }
}

function readOf<E extends string | null>(etag: E, target: EntityTarget | null = null): PublicRead<E, string> {
  return { etag, target, value: 'payload' }
}

beforeEach(() => {
  trackPageView.mockClear()
})

describe('public read runner — redirect passthrough', () => {
  it('passes a redirect signal through untouched and records no page view', async () => {
    const context = makePublicCtx()
    const signal = redirect()
    const load = (): Promise<string | ContentRedirectSignal> => Promise.resolve(signal)

    const verdict = await servePublicDetailRead(
      context,
      ETAG,
      load,
      () => readOf(ETAG),
      (value, etag) => ({ kind: 'served', etag, value }),
    )

    expect(verdict).toBe(signal)
    expect(trackPageView).not.toHaveBeenCalled()
  })
})

describe('public read runner — not-modified verdict', () => {
  it('a matching If-None-Match yields not-modified and records no page view', async () => {
    const context = makePublicCtx()
    const load = vi.fn((): Promise<string> => Promise.resolve('listing'))

    const verdict = await servePublicRead(
      context,
      ETAG,
      load,
      () => readOf(ETAG),
      (value, etag) => ({ kind: 'served', etag, value }),
    )

    expect(verdict).toEqual({ kind: 'not-modified', etag: ETAG })
    expect(load).toHaveBeenCalledTimes(1)
    expect(trackPageView).not.toHaveBeenCalled()
  })

  it('a non-matching If-None-Match is served instead', async () => {
    const context = makePublicCtx()
    const load = (): Promise<string> => Promise.resolve('listing')

    const verdict = await servePublicRead(
      context,
      OTHER_ETAG,
      load,
      () => readOf(ETAG),
      (value, etag) => ({ kind: 'served', etag, value }),
    )

    expect(verdict).toEqual({ kind: 'served', etag: ETAG, value: 'payload' })
  })
})

describe('public read runner — served verdict', () => {
  it('a served read records exactly one page view with the read target and shared options', async () => {
    const context = makePublicCtx({ clientAddress: '203.0.113.9' })
    const target: EntityTarget = { type: 'post', ownerId: 7 }
    const load = vi.fn((): Promise<string> => Promise.resolve('body-html'))

    const verdict = await servePublicRead(
      context,
      OTHER_ETAG,
      load,
      (loaded) => ({ etag: ETAG, target, value: `${loaded}-resolved` }),
      (value, etag) => ({ kind: 'served', etag, value }),
    )

    expect(verdict).toEqual({ kind: 'served', etag: ETAG, value: 'body-html-resolved' })
    expect(load).toHaveBeenCalledTimes(1)
    expect(trackPageView).toHaveBeenCalledTimes(1)
    expect(trackPageView).toHaveBeenCalledWith(context.requestFacts, target, {
      isAdmin: false,
      clientAddress: '203.0.113.9',
    })
  })

  it('an admin viewer is tracked with isAdmin in the shared options', async () => {
    const context = makeAuthedCtx({ role: 'admin', clientAddress: '198.51.100.4' })
    const load = (): Promise<string> => Promise.resolve('listing')

    await servePublicRead(
      context,
      OTHER_ETAG,
      load,
      () => readOf(ETAG),
      (value, etag) => ({ kind: 'served', etag, value }),
    )

    expect(trackPageView).toHaveBeenCalledTimes(1)
    expect(trackPageView).toHaveBeenCalledWith(context.requestFacts, null, {
      isAdmin: true,
      clientAddress: '198.51.100.4',
    })
  })
})

describe('public read runner — nullable detail etags', () => {
  it('a null etag is always served, even against a catch-all If-None-Match', async () => {
    const context = makePublicCtx()
    const load = (): Promise<string> => Promise.resolve('draft-payload')

    const verdict = await servePublicRead(
      context,
      '*',
      load,
      () => readOf(null),
      (value, etag) => ({ kind: 'served', etag, value }),
    )

    expect(verdict).toEqual({ kind: 'served', etag: null, value: 'payload' })
    expect(trackPageView).toHaveBeenCalledTimes(1)
    expect(trackPageView).toHaveBeenCalledWith(context.requestFacts, null, {
      isAdmin: false,
      clientAddress: context.clientAddress,
    })
  })
})

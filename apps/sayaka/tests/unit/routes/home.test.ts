import type { ListingPageLoaderData } from '@kobato/api/floor/catalog/listing'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { ORPCError } from '@orpc/client'
import { RouterContextProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { loader } from '@/routes/home'
import { fetchContent, notFound } from '@/server/content-response'
import { createSayakaRequestContext, sayakaRequestContext, type SayakaRequestContext } from '@/server/request-context'

const DEFAULT_BOOTSTRAP = {
  admin: false,
  currentUser: null,
  blogSettings: null,
  fonts: null,
  theme: null,
  csrfToken: 'csrf',
  installState: 'installed',
  rum: null,
  i18n: { locale: 'zh-CN', revision: 'r1', messages: {} },
}

function makeContext(client?: Partial<SayakaRequestContext['client']>): SayakaRequestContext {
  const baseClient = { public: { content: { bootstrap: async () => DEFAULT_BOOTSTRAP } } }
  return createSayakaRequestContext({
    cspNonce: 'nonce',
    client: unsafeCast<SayakaRequestContext['client']>(client ?? baseClient),
    responseHeaders: new Headers(),
    takeResourceStream: () => null,
    analyticsEventId: 'event-id',
  })
}

describe('fetchContent upstream boundary mapping', () => {
  it('returns the bare business DTO with its response ETag header', async () => {
    const ctx = makeContext()
    const listing = { marker: 'listing' }
    const result = await fetchContent(ctx, async (options) => {
      options.context.responseHeaders.set('ETag', 'W/"abc"')
      return listing
    })
    expect(result).toEqual({ dto: listing, etag: 'W/"abc"' })
  })

  it('throws a 301/302 Response for a content redirect signal', async () => {
    for (const status of [301, 302] as const) {
      const error = await fetchContent(makeContext(), async () => ({ kind: 'redirect', to: '/', status })).catch(
        (thrown: unknown) => thrown,
      )
      expect(error).toBeInstanceOf(Response)
      const response = unsafeCast<Response>(error)
      expect(response.status).toBe(status)
      expect(response.headers.get('location')).toBe('/')
    }
  })

  it('throws a 304 Response with the representation headers for a not-modified signal', async () => {
    const client = {
      public: { content: { bootstrap: vi.fn(async () => ({ i18n: { locale: 'en-US' } })) } },
    }
    const ctx = createSayakaRequestContext({
      cspNonce: 'nonce',
      client: unsafeCast<SayakaRequestContext['client']>(client),
      responseHeaders: new Headers(),
      takeResourceStream: () => null,
      analyticsEventId: 'event-id',
    })
    const error = await fetchContent(ctx, async () => ({ kind: 'not-modified', etag: 'W/"abc"' })).catch(
      (thrown: unknown) => thrown,
    )
    expect(error).toBeInstanceOf(Response)
    const response = unsafeCast<Response>(error)
    expect(response.status).toBe(304)
    expect(response.headers.get('etag')).toBe('W/"abc"')
    expect(response.headers.get('content-language')).toBe('en-US')
    expect(response.headers.get('cache-control')).toBe('private, no-cache')
    expect(response.headers.get('vary')).toBe('Cookie')
  })

  it('maps an oRPC NOT_FOUND to a thrown 404 Response', async () => {
    const error = await fetchContent(makeContext(), async () => {
      throw new ORPCError('NOT_FOUND', { message: 'missing' })
    }).catch((thrown: unknown) => thrown)
    expect(error).toBeInstanceOf(Response)
    expect(unsafeCast<Response>(error).status).toBe(404)
  })

  it('rethrows other failures untouched', async () => {
    const failure = new Error('boom')
    await expect(
      fetchContent(makeContext(), async () => {
        throw failure
      }),
    ).rejects.toBe(failure)
  })
})

describe('notFound', () => {
  it('throws a 404 Response', () => {
    try {
      notFound()
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(Response)
      expect(unsafeCast<Response>(error).status).toBe(404)
    }
  })
})

describe('home loader', () => {
  type HomeFn = (
    input: { num?: string },
    options?: { context: { responseHeaders: Headers } },
  ) => Promise<ListingPageLoaderData>

  function makeArgs(home: HomeFn) {
    const homeMock = vi.fn(home)
    const client = {
      public: {
        content: {
          bootstrap: vi.fn(async () => ({ i18n: { locale: 'zh-CN' } })),
          home: homeMock,
        },
      },
    }
    const ctx = createSayakaRequestContext({
      cspNonce: 'nonce',
      client: unsafeCast<SayakaRequestContext['client']>(client),
      responseHeaders: new Headers(),
      takeResourceStream: () => null,
      analyticsEventId: 'event-id',
    })
    const provider = new RouterContextProvider()
    provider.set(sayakaRequestContext, ctx)
    return {
      ctx,
      args: {
        request: new Request('http://localhost/page/2'),
        url: new URL('http://localhost/page/2'),
        pattern: '/page/:num',
        context: provider,
        params: { num: '2' },
      },
      client: { ...client, homeMock },
    }
  }

  it('returns the bare listing DTO with its ETag header and the request analytics id', async () => {
    const listing = unsafeCast<ListingPageLoaderData>({ pageNum: 2, listingNowIso: 'now' })
    const { args } = makeArgs(async (_input, options) => {
      options?.context.responseHeaders.set('ETag', 'W/"home"')
      return listing
    })
    const result = unsafeCast<{ data: Record<string, unknown>; init: { headers: Record<string, string> } }>(
      await loader(args),
    )
    expect(result.init.headers).toEqual({ ETag: 'W/"home"' })
    expect(result.data).toMatchObject({ pageNum: 2, listingNowIso: 'now', eid: 'event-id' })
  })

  it('passes the page number and client options to kobato', async () => {
    const listing = unsafeCast<ListingPageLoaderData>({ pageNum: 2 })
    const { args, client } = makeArgs(async () => listing)
    const request = new Request('http://localhost/page/2', { headers: { 'if-none-match': 'W/"home"' } })
    await loader({
      request,
      url: new URL(request.url),
      pattern: args.pattern,
      context: args.context,
      params: args.params,
    })
    const firstCall = client.homeMock.mock.calls[0]
    expect(firstCall?.[0]).toEqual({ num: '2' })
    expect(firstCall?.[1]?.context.responseHeaders).toBeInstanceOf(Headers)
  })
})

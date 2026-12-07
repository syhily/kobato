import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { createStubKobato, stubCallsFor } from '@kobato/sdk/testing/stub-kobato'
import { ORPCError } from '@orpc/client'
import { makeSayakaLoaderArgs } from '@tests/utils/stub-kobato'
import { describe, expect, it } from 'vitest'

import { loader as ogLoader } from '@/routes/images-og'
import { loader as ogCategoryLoader } from '@/routes/images-og-category'

const PNG_BODY = 'png-bytes'
const OG_ETAG = '"ab554873464b79043dc5fa009ad77f8b"'

type AnyImageLoader = (args: never) => Promise<Response>

function lowercasedHeaders(response: Response): Record<string, string> {
  return Object.fromEntries([...response.headers].map(([name, value]) => [name.toLowerCase(), value]))
}

function okStub() {
  return createStubKobato({
    'public.images.og': () => ({
      kind: 'ok',
      body: new Blob([PNG_BODY], { type: 'image/png' }),
      etag: OG_ETAG,
      contentType: 'image/png',
      cacheControl: 'public, max-age=3600',
      contentLanguage: null,
    }),
  })
}

async function invoke(
  loader: AnyImageLoader,
  path: string,
  params: Record<string, string> = {},
): Promise<{
  stub: ReturnType<typeof okStub>
  response: Response
}> {
  const stub = okStub()
  const { args } = makeSayakaLoaderArgs({ stub, request: new Request(`http://localhost${path}`), params })
  return { stub, response: await loader(unsafeCast<never>(args)) }
}

describe('og image resource routes — the /images/og URLs relay their procedure answer', () => {
  it('relays a 200 PNG with the exact profile and ETag the procedure names', async () => {
    const { stub, response } = await invoke(ogLoader as AnyImageLoader, '/images/og/hello-world.png', {
      filename: 'hello-world.png',
    })
    expect(stubCallsFor(stub, 'public.images.og')).toEqual([
      { path: 'public.images.og', input: { slug: 'hello-world', category: undefined, ifNoneMatch: undefined } },
    ])
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('image/png')
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600')
    expect(response.headers.get('Content-Language')).toBeNull()
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(response.headers.get('ETag')).toBe(OG_ETAG)
    expect(response.headers.get('Set-Cookie')).toBeNull()
    await expect(response.text()).resolves.toBe(PNG_BODY)
  })

  it('addresses the category scope for /images/og/cats/:slug.png', async () => {
    const { stub, response } = await invoke(ogCategoryLoader as AnyImageLoader, '/images/og/cats/tech.png', {
      filename: 'tech.png',
    })
    expect(stubCallsFor(stub, 'public.images.og')).toEqual([
      { path: 'public.images.og', input: { slug: 'tech', category: true, ifNoneMatch: undefined } },
    ])
    expect(response.status).toBe(200)
    await expect(response.text()).resolves.toBe(PNG_BODY)
  })

  it('answers a 404 for a filename without the .png suffix', async () => {
    const stub = okStub()
    const { args } = makeSayakaLoaderArgs({
      stub,
      request: new Request('http://localhost/images/og/hello'),
      params: { filename: 'hello' },
    })
    await expect(ogLoader(unsafeCast<never>(args))).rejects.toMatchObject({ status: 404 })
    expect(stub.calls).toHaveLength(0)
  })

  it('relays the fallback redirect as a 302 with Location and no cache profile', async () => {
    const stub = createStubKobato({
      'public.images.og': () => ({
        kind: 'redirect',
        location: 'https://example.com/images/open-graph.png',
        cacheControl: null,
      }),
    })
    const { args } = makeSayakaLoaderArgs({
      stub,
      request: new Request('http://localhost/images/og/missing.png'),
      params: { filename: 'missing.png' },
    })
    const response = await ogLoader(unsafeCast<never>(args))
    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe('https://example.com/images/open-graph.png')
    expect(response.headers.get('Cache-Control')).toBeNull()
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
    await expect(response.text()).resolves.toBe('')
  })

  it('relays a redirect cache profile when the procedure names one', async () => {
    const stub = createStubKobato({
      'public.images.og': () => ({
        kind: 'redirect',
        location: 'https://example.com/images/open-graph.png',
        cacheControl: 'public, max-age=300',
      }),
    })
    const { args } = makeSayakaLoaderArgs({
      stub,
      request: new Request('http://localhost/images/og/missing.png'),
      params: { filename: 'missing.png' },
    })
    const response = await ogLoader(unsafeCast<never>(args))
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300')
  })
})

describe('og image resource routes — conditional GET', () => {
  it('forwards the inbound if-none-match on /images/og/:slug.png and answers a body-less 304', async () => {
    const stub = createStubKobato({
      'public.images.og': () => ({
        kind: 'not-modified',
        etag: OG_ETAG,
        contentType: 'image/png',
        cacheControl: 'public, max-age=3600',
        contentLanguage: null,
      }),
    })
    const { args } = makeSayakaLoaderArgs({
      stub,
      request: new Request('http://localhost/images/og/hello-world.png', {
        headers: { 'If-None-Match': `W/${OG_ETAG}` },
      }),
      params: { filename: 'hello-world.png' },
    })
    const response = await ogLoader(unsafeCast<never>(args))
    expect(stubCallsFor(stub, 'public.images.og')[0]?.input).toMatchObject({ ifNoneMatch: `W/${OG_ETAG}` })
    expect(response.status).toBe(304)
    expect(lowercasedHeaders(response)).toEqual({
      'cache-control': 'public, max-age=3600',
      'content-type': 'image/png',
      etag: OG_ETAG,
      'x-content-type-options': 'nosniff',
    })
    await expect(response.text()).resolves.toBe('')
  })

  it('forwards the inbound if-none-match on the category scope route and answers a body-less 304', async () => {
    const stub = createStubKobato({
      'public.images.og': () => ({
        kind: 'not-modified',
        etag: OG_ETAG,
        contentType: 'image/png',
        cacheControl: 'public, max-age=3600',
        contentLanguage: null,
      }),
    })
    const { args } = makeSayakaLoaderArgs({
      stub,
      request: new Request('http://localhost/images/og/cats/tech.png', {
        headers: { 'If-None-Match': `W/${OG_ETAG}` },
      }),
      params: { filename: 'tech.png' },
    })
    const response = await ogCategoryLoader(unsafeCast<never>(args))
    expect(stubCallsFor(stub, 'public.images.og')[0]?.input).toMatchObject({
      slug: 'tech',
      category: true,
      ifNoneMatch: `W/${OG_ETAG}`,
    })
    expect(response.status).toBe(304)
    expect(lowercasedHeaders(response)).toEqual({
      'cache-control': 'public, max-age=3600',
      'content-type': 'image/png',
      etag: OG_ETAG,
      'x-content-type-options': 'nosniff',
    })
    await expect(response.text()).resolves.toBe('')
  })
})

describe('og image resource routes — error translation', () => {
  it('answers 404 when the procedure raises NOT_FOUND', async () => {
    const stub = createStubKobato({
      'public.images.og': () => {
        throw new ORPCError('NOT_FOUND', { message: 'Not Found' })
      },
    })
    const { args } = makeSayakaLoaderArgs({
      stub,
      request: new Request('http://localhost/images/og/x.png'),
      params: { filename: 'x.png' },
    })
    await expect(ogLoader(unsafeCast<never>(args))).rejects.toMatchObject({ status: 404 })
  })
})

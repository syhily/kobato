import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { githubRouter } from '@kobato/server/http/controllers/public/github.controller'
import { wipeMemoryCache } from '@kobato/server/infra/cache/memory-store'
import { flushPendingCacheWrites, clear } from '@kobato/server/infra/cache/registry'
import { clearRateLimits } from '@kobato/server/infra/rate-limit'
import { setDnsLookupOverride } from '@kobato/server/infra/safe-fetch'
import { makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { installFetch, jsonResponse } from '@kobato/test/fetch'
import { beforeEach, describe, expect, it } from 'vitest'
import z from 'zod'

const rpcResultSchema1 = z.looseObject({ avatar: verbatimStringSchema })
const rpcResultSchema2 = z.looseObject({
  tagName: verbatimStringSchema,
  htmlUrl: verbatimStringSchema,
  name: verbatimStringSchema,
  publishedAt: verbatimStringSchema,
})

const dnsSeam = async () => [{ address: '203.0.113.10', family: 4 }]
setDnsLookupOverride(dnsSeam)

const { RPCHandler } = await import('@orpc/server/fetch')
const handler = new RPCHandler(githubRouter)

async function call(path: string, input: unknown) {
  const result = await handler.handle(
    new Request(`http://localhost/rpc${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ json: input }),
    }),
    { prefix: '/rpc', context: makePublicCtx() },
  )
  if (!result.matched) {
    throw new Error(`No route matched for ${path}`)
  }
  return result.response
}

describe('github controller', () => {
  const mockFetch = installFetch()

  beforeEach(async () => {
    mockFetch.reset()
    clearRateLimits()
    globalThis.fetch = testFixture<typeof globalThis.fetch>(mockFetch.fetch)
    await flushPendingCacheWrites()
    clear('githubAvatar')
    clear('githubRelease')
    wipeMemoryCache()
  })

  it('avatar returns the data URL produced by the domain service', async () => {
    mockFetch.enqueue(
      /avatars\.githubusercontent\.com/,
      new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer, {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      }),
    )

    const response = await call('/avatar', {})
    expect(response.status).toBe(200)
    const body = await parseRpcJson(response, rpcResultSchema1)
    expect(body.avatar).toBe('data:image/png;base64,iVBORw==')
  })

  it('avatar passes through the empty-string fallback for a failed upstream', async () => {
    mockFetch.enqueue(/avatars\.githubusercontent\.com/, new Response('not found', { status: 404 }))

    const response = await call('/avatar', {})
    expect(response.status).toBe(200)
    const body = await parseRpcJson(response, rpcResultSchema1)
    expect(body.avatar).toBe('')
  })

  it('release returns parsed release info on success', async () => {
    mockFetch.enqueue(
      /api\.github\.com\/repos\/[^/]+\/[^/]+\/releases\/latest/,
      jsonResponse({
        tag_name: 'v1.2.3',
        html_url: 'https://github.com/syhily/kobato/releases/tag/v1.2.3',
        name: 'Release 1.2.3',
        published_at: '2024-01-01T00:00:00Z',
      }),
    )

    const response = await call('/release', {})
    expect(response.status).toBe(200)
    const body = await parseRpcJson(response, rpcResultSchema2)
    expect(body.tagName).toBe('v1.2.3')
    expect(body.htmlUrl).toBe('https://github.com/syhily/kobato/releases/tag/v1.2.3')
    expect(body.name).toBe('Release 1.2.3')
    expect(body.publishedAt).toBe('2024-01-01T00:00:00Z')
  })

  it('release throws when upstream fails', async () => {
    mockFetch.enqueue(
      /api\.github\.com\/repos\/[^/]+\/[^/]+\/releases\/latest/,
      new Response('not found', { status: 404 }),
    )

    const response = await call('/release', {})
    expect(response.status).toBe(500)
  })
})

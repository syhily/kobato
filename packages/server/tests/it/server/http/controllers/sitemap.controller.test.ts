import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { post as postTable } from '@kobato/db/sqlite/schema/post'
import { representationRevisionsFor } from '@kobato/server/floor/settings/representation-scopes'
import { countEntryFiles, wipeCache } from '@kobato/server/infra/cache/file-store'
import { wipeMemoryCache } from '@kobato/server/infra/cache/memory-store'
import { resetCacheCounterMemo } from '@kobato/server/infra/cache/registry'
import { clearRateLimits } from '@kobato/server/infra/rate-limit'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { callRpc, parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const rpcResultSchema1 = z.looseObject({
  kind: z.literal('ok'),
  body: verbatimStringSchema,
  etag: verbatimStringSchema,
  contentType: verbatimStringSchema,
  cacheControl: verbatimStringSchema,
  contentLanguage: z.union([verbatimStringSchema, z.null()]),
})
const rpcResultSchema2 = z.looseObject({
  kind: z.literal('not-modified'),
  etag: verbatimStringSchema,
  contentType: verbatimStringSchema,
  cacheControl: verbatimStringSchema,
  contentLanguage: z.union([verbatimStringSchema, z.null()]),
})

const throughSpy = vi.spyOn(await import('@kobato/server/infra/cache/registry'), 'through')

const db = getTestDb()
const REVISIONS = representationRevisionsFor(TEST_BLOG_SETTINGS_BUNDLE)

async function seedPublishedPost(slug: string): Promise<void> {
  const [meta] = await db
    .insert(postTable)
    .values({ slug, title: slug, summary: '', published: true, publishedAt: new Date('2020-01-01'), visible: true })
    .returning({ id: postTable.id })
  const [revision] = await db
    .insert(contentTable)
    .values({ type: 'post', ownerId: meta!.id, revisionNo: 1, status: 'published', body: [] })
    .returning({ id: contentTable.id })
  await db.update(postTable).set({ publishedRevisionId: revision!.id }).where(eq(postTable.id, meta!.id))
}

async function callSitemap(input: Record<string, unknown>): Promise<Response> {
  return callRpc('/public/sitemap/xml', input, makePublicCtx({ db }))
}

beforeEach(async () => {
  throughSpy.mockClear()
  clearRateLimits()
  await clearAllTables(db)
  await wipeCache()
  wipeMemoryCache()
  resetCacheCounterMemo()
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
})

describe('public.sitemap.xml', () => {
  it('builds the sitemap from the pinned settings + sitemap revision on cache miss', async () => {
    await seedPublishedPost('hello')
    const res = await callSitemap({})
    expect(res.status).toBe(200)
    const answer = await parseRpcJson(res, rpcResultSchema1)
    expect(answer.kind).toBe('ok')
    expect(answer.contentType).toBe('application/xml; charset=utf-8')
    expect(answer.cacheControl).toBe('public, no-cache')
    expect(answer.contentLanguage).toBeNull()
    expect(answer.etag).toMatch(/^"[0-9a-f]{32}"$/)
    expect(answer.body).toContain('<urlset')
    expect(answer.body).toContain('/posts/hello')
    expect(throughSpy).toHaveBeenCalledWith(
      'sitemap',
      { settingsRevision: REVISIONS.sitemap },
      expect.any(Object),
      expect.any(Function),
    )
  })

  it('serves the second call from the cache entry without rebuilding', async () => {
    await seedPublishedPost('cached-post')
    const first = await parseRpcJson(await callSitemap({}), rpcResultSchema1)
    await vi.waitFor(async () => {
      expect(await countEntryFiles('sitemap')).toBe(1)
    })

    const second = await parseRpcJson(await callSitemap({}), rpcResultSchema1)

    expect(second.body).toBe(first.body)
    expect(second.etag).toBe(first.etag)
    expect(throughSpy).toHaveBeenCalledTimes(2)
  })

  it('answers not-modified on a matching ifNoneMatch', async () => {
    const first = await parseRpcJson(await callSitemap({}), rpcResultSchema1)
    const second = await parseRpcJson(await callSitemap({ ifNoneMatch: first.etag }), rpcResultSchema2)

    expect(second.kind).toBe('not-modified')
    expect(second.etag).toBe(first.etag)
    expect(second.contentType).toBe(first.contentType)
    expect(second.cacheControl).toBe(first.cacheControl)
    expect(second.contentLanguage).toBeNull()
  })

  it('returns 429 when the sitemap bucket is exhausted', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: { ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!, resource: { windowSeconds: 60, maxAttempts: 2 } },
    })
    const awaited1 = await callSitemap({})
    expect(awaited1.status).toBe(200)
    const awaited2 = await callSitemap({})
    expect(awaited2.status).toBe(200)
    const awaited3 = await callSitemap({})
    expect(awaited3.status).toBe(429)
  })
})

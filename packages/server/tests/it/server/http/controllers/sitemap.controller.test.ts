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
import { requestResource } from '@kobato/server/tests/utils/resource-http'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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

function callSitemap(ifNoneMatch?: string): Promise<Response> {
  return requestResource('/sitemap.xml', {
    db,
    headers: ifNoneMatch === undefined ? {} : { 'if-none-match': ifNoneMatch },
  })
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

describe('plain HTTP GET /sitemap.xml', () => {
  it('builds the sitemap from the pinned settings + sitemap revision on cache miss', async () => {
    await seedPublishedPost('hello')
    const res = await callSitemap()
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/xml; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe('public, no-cache')
    expect(res.headers.get('content-language')).toBeNull()
    expect(res.headers.get('etag')).toMatch(/^"[0-9a-f]{32}"$/)
    const body = await res.text()
    expect(body).toContain('<urlset')
    expect(body).toContain('/posts/hello')
    expect(throughSpy).toHaveBeenCalledWith(
      'sitemap',
      { settingsRevision: REVISIONS.sitemap },
      expect.any(Object),
      expect.any(Function),
    )
  })

  it('serves the second call from the cache entry without rebuilding', async () => {
    await seedPublishedPost('cached-post')
    const first = await callSitemap()
    const firstBody = await first.text()
    await vi.waitFor(async () => {
      expect(await countEntryFiles('sitemap')).toBe(1)
    })

    const second = await callSitemap()

    expect(await second.text()).toBe(firstBody)
    expect(second.headers.get('etag')).toBe(first.headers.get('etag'))
    expect(throughSpy).toHaveBeenCalledTimes(2)
  })

  it('answers 304 on a matching If-None-Match', async () => {
    const first = await callSitemap()
    await first.text()
    const etag = first.headers.get('etag')
    const second = await callSitemap(etag ?? undefined)

    expect(second.status).toBe(304)
    expect(second.headers.get('etag')).toBe(etag)
    expect(second.headers.get('content-type')).toBe('application/xml; charset=utf-8')
    expect(second.headers.get('cache-control')).toBe('public, no-cache')
    expect(second.headers.get('content-language')).toBeNull()
    expect(await second.text()).toBe('')
  })

  it('returns 429 when the sitemap bucket is exhausted', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: { ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!, resource: { windowSeconds: 60, maxAttempts: 2 } },
    })
    const awaited1 = await callSitemap()
    expect(awaited1.status).toBe(200)
    const awaited2 = await callSitemap()
    expect(awaited2.status).toBe(200)
    const awaited3 = await callSitemap()
    expect(awaited3.status).toBe(429)
  })
})

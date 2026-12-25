import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { post as postTable } from '@kobato/db/sqlite/schema/post'
import { postTag } from '@kobato/db/sqlite/schema/post-tag'
import { category as categoryTable, tag as tagTable } from '@kobato/db/sqlite/schema/taxonomy'
import { representationRevisionsFor } from '@kobato/server/floor/settings/representation-scopes'
import { APP_VERSION } from '@kobato/server/infra/app-identity'
import { countEntryFiles, wipeCache } from '@kobato/server/infra/cache/file-store'
import { wipeMemoryCache } from '@kobato/server/infra/cache/memory-store'
import { get, resetCacheCounterMemo } from '@kobato/server/infra/cache/registry'
import { clearRateLimits } from '@kobato/server/infra/rate-limit'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { requestResource } from '@kobato/server/tests/utils/resource-http'
import { getTestRuntime } from '@kobato/server/tests/utils/test-runtime'

const feedGeneratorModule = await import('@kobato/server/render/feed/generator')
const realGenerateFeeds = feedGeneratorModule.generateFeeds
let generateFeedsCount = 0
const baseFeedRuntime = getTestRuntime()
const countingRuntime = {
  ...baseFeedRuntime,
  integrations: {
    ...baseFeedRuntime.integrations,
    publicResources: {
      generateFeeds: async (input: {
        db: Database
        scope: { category?: string; tag?: string }
        locale: AppLocale
        settings: BlogSettingsBundle | null
      }) => {
        generateFeedsCount += 1
        return realGenerateFeeds(input.db, { ...input.scope, locale: input.locale, settings: input.settings })
      },
    },
  },
}
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const zodSchema1 = z.object({ rss: z.string().trim(), atom: z.string().trim() })

const db = getTestDb()

function feedParams(scope: string, locale: AppLocale = 'zh-CN') {
  return {
    scope,
    locale,
    version: APP_VERSION,
    settingsRevision: representationRevisionsFor(getBlogSettingsBundleSync()).feed,
  }
}

async function waitForCachedFeed(scope: string, locale: AppLocale = 'zh-CN'): Promise<void> {
  await vi.waitFor(async () => {
    const cached = await get('feed', feedParams(scope, locale), zodSchema1)
    expect(cached?.rss).toContain('<rss')
  })
}

async function seedFeedPost(slug: string, categoryId?: number, tagId?: number): Promise<void> {
  const rows = await db
    .insert(postTable)
    .values({
      slug,
      title: slug,
      summary: 'feed summary',
      published: true,
      publishedAt: new Date('2024-01-01'),
      firstPublishedAt: new Date('2024-01-01'),
      visible: true,
      categoryId: categoryId ?? null,
    })
    .returning({ id: postTable.id })
  const postId = rows[0].id
  if (tagId !== undefined) {
    await db.insert(postTag).values({ postId, tagId })
  }
  const revisions = await db
    .insert(contentTable)
    .values({ type: 'post', ownerId: postId, revisionNo: 1, status: 'published', body: [] })
    .returning({ id: contentTable.id })
  await db.update(postTable).set({ publishedRevisionId: revisions[0].id }).where(eq(postTable.id, postId))
}

async function seedCategory(slug: string): Promise<number> {
  const rows = await db
    .insert(categoryTable)
    .values({ name: slug, slug, cover: '' })
    .returning({ id: categoryTable.id })
  return rows[0].id
}

async function seedTag(slug: string): Promise<number> {
  const rows = await db.insert(tagTable).values({ name: slug, slug }).returning({ id: tagTable.id })
  return rows[0].id
}

function callFeed(url: string, headers?: Record<string, string>, clientAddress?: string): Promise<Response> {
  return requestResource(url, {
    db,
    headers,
    runtime: countingRuntime,
    ...(clientAddress === undefined ? {} : { clientAddress }),
  })
}

beforeEach(async () => {
  generateFeedsCount = 0
  clearRateLimits()
  await clearAllTables(db)
  await wipeCache()
  wipeMemoryCache()
  resetCacheCounterMemo()
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  await seedFeedPost('hello-feed')
})

describe('plain HTTP public feeds', () => {
  it('answers /feed with a real rss feed carrying the captured representation', async () => {
    const res = await callFeed('/feed')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/xml; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe('public, no-cache')
    expect(res.headers.get('content-language')).toBe('zh-CN')
    expect(res.headers.get('etag')).toMatch(/^"[0-9a-f]{32}"$/)
    const body = await res.text()
    expect(body).toContain('<rss')
    expect(body).toContain('hello-feed')
  })

  it('answers /feed/atom with the atom content type', async () => {
    const res = await callFeed('/feed/atom')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/atom+xml; charset=utf-8')
    const body = await res.text()
    expect(body).toContain('<feed')
    expect(body).toContain('hello-feed')
  })

  it('answers a category feed when the scope resolves', async () => {
    const categoryId = await seedCategory('code')
    await seedFeedPost('code-post', categoryId)
    const res = await callFeed('/cats/code/feed')
    expect(res.status).toBe(200)
    const body = await res.text()
    expect(body).toContain('code-post')
    expect(body).not.toContain('hello-feed')
  })

  it('answers a tag feed when the scope resolves', async () => {
    const tagId = await seedTag('ai')
    await seedFeedPost('tagged-post', undefined, tagId)
    const res = await callFeed('/tags/ai/feed/atom')
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('tagged-post')
  })

  it('answers 404 for an unknown category scope', async () => {
    const res = await callFeed('/cats/nope/feed')
    expect(res.status).toBe(404)
  })

  it('answers 404 for an unknown tag scope', async () => {
    const res = await callFeed('/tags/nope/feed/atom')
    expect(res.status).toBe(404)
  })
})

describe('plain HTTP public feeds — conditional requests and caching', () => {
  it('answers 304 with matching headers on a matching If-None-Match', async () => {
    const first = await callFeed('/feed')
    const etag = first.headers.get('etag')!
    await first.text()
    await waitForCachedFeed('all')

    const second = await callFeed('/feed', { 'if-none-match': etag })

    expect(second.status).toBe(304)
    expect(second.headers.get('etag')).toBe(etag)
    expect(second.headers.get('content-type')).toBe('application/xml; charset=utf-8')
    expect(second.headers.get('cache-control')).toBe('public, no-cache')
    expect(second.headers.get('content-language')).toBe('zh-CN')
    expect(await second.text()).toBe('')
    expect(generateFeedsCount).toBe(1)
  })

  it('ignores a stale If-None-Match and answers 200', async () => {
    const res = await callFeed('/feed', { 'if-none-match': '"stale"' })
    expect(res.status).toBe(200)
  })

  it('weak-comparable If-None-Match (the compressed 200 header) still matches', async () => {
    const first = await callFeed('/feed')
    const etag = first.headers.get('etag')!
    await first.text()
    await waitForCachedFeed('all')
    const second = await callFeed('/feed', { 'if-none-match': `W/${etag}` })
    expect(second.status).toBe(304)
    expect(second.headers.get('etag')).toBe(etag)
  })

  it('serves a cache hit without regenerating the feed and keeps the etag stable', async () => {
    const first = await callFeed('/feed')
    const firstBody = await first.text()
    expect(generateFeedsCount).toBe(1)
    await waitForCachedFeed('all')

    const second = await callFeed('/feed')
    expect(second.status).toBe(200)
    expect(generateFeedsCount).toBe(1)
    expect(second.headers.get('etag')).toBe(first.headers.get('etag'))
    expect(await second.text()).toBe(firstBody)
  })

  it('namespaces the cache entry per scope', async () => {
    const categoryId = await seedCategory('tech')
    const tagId = await seedTag('tech')
    await seedFeedPost('tech-post', categoryId, tagId)
    await callFeed('/cats/tech/feed')
    await waitForCachedFeed('cat:tech')
    expect(await get('feed', feedParams('all'), zodSchema1)).toBeNull()

    await callFeed('/tags/tech/feed/atom')
    await vi.waitFor(async () => {
      const cached = await get('feed', feedParams('tag:tech'), zodSchema1)
      expect(cached?.atom).toContain('<feed')
    })
    expect(await countEntryFiles('feed')).toBe(2)
  })

  it('keys the en-US variant separately from zh-CN', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, locale: 'en-US' },
    })
    const en = await callFeed('/feed')
    expect(en.headers.get('content-language')).toBe('en-US')
    await en.text()
    await waitForCachedFeed('all', 'en-US')
    expect(await get('feed', feedParams('all', 'zh-CN'), zodSchema1)).toBeNull()
  })
})

describe('plain HTTP public feeds — rate limits', () => {
  it('returns 429 when the feed bucket is exhausted and keeps the sitemap bucket separate', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        resource: { windowSeconds: 60, maxAttempts: 1 },
      },
    })
    const awaited1 = await callFeed('/feed')
    expect(awaited1.status).toBe(200)
    const awaited2 = await callFeed('/feed')
    expect(awaited2.status).toBe(429)
    expect(awaited2.headers.get('retry-after')).not.toBeNull()
    const awaited3 = await callFeed('/feed/atom')
    expect(awaited3.status).toBe(429)

    const sitemap = await callFeed('/sitemap.xml')
    expect(sitemap.status).toBe(200)
  })
})

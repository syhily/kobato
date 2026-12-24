import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { imageResolveThumbhashOutputSchema } from '@kobato/api/contracts/public/images'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { image as imageTable } from '@kobato/db/sqlite/schema/media'
import { page as pageTable } from '@kobato/db/sqlite/schema/page'
import { post as postTable } from '@kobato/db/sqlite/schema/post'
import { category as categoryTable } from '@kobato/db/sqlite/schema/taxonomy'
import { wipeCache } from '@kobato/server/infra/cache/file-store'
import { wipeMemoryCache } from '@kobato/server/infra/cache/memory-store'
import { flushPendingCacheWrites, resetCacheCounterMemo } from '@kobato/server/infra/cache/registry'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { requestResource } from '@kobato/server/tests/utils/resource-http'
import { call } from '@orpc/server'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { clearRateLimits, tryResourceRateLimit } = await import('@kobato/server/infra/rate-limit')
const { imageRouter } = await import('@kobato/server/http/controllers/public/image.controller')

const db = getTestDb()

function bundleWithLocalQuotes(): BlogSettingsBundle {
  const sidebar = TEST_BLOG_SETTINGS_BUNDLE.sidebar!
  return {
    ...TEST_BLOG_SETTINGS_BUNDLE,
    sidebar: { sidebar: { ...sidebar.sidebar, dailyQuote: { source: 'local', customQuotes: [] } } },
  }
}

const LOCAL_QUOTE_BUNDLE = bundleWithLocalQuotes()

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('offline', { status: 503 })),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const COVER_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

async function seedLivePost(slug: string, overrides: { summary?: string } = {}): Promise<void> {
  const rows = await db
    .insert(postTable)
    .values({
      slug,
      title: 'Post',
      summary: overrides.summary ?? 'Summary',
      cover: COVER_DATA_URI,
      published: true,
      publishedAt: new Date('2024-01-01'),
      firstPublishedAt: new Date('2024-01-01'),
      visible: true,
    })
    .returning({ id: postTable.id })
  const revisions = await db
    .insert(contentTable)
    .values({ type: 'post', ownerId: rows[0]!.id, revisionNo: 1, status: 'published', body: [] })
    .returning({ id: contentTable.id })
  await db.update(postTable).set({ publishedRevisionId: revisions[0]!.id }).where(eq(postTable.id, rows[0]!.id))
}

async function seedLivePage(slug: string): Promise<void> {
  const rows = await db
    .insert(pageTable)
    .values({
      slug,
      title: 'Page',
      summary: 'Page summary',
      cover: COVER_DATA_URI,
      published: true,
      publishedAt: new Date('2024-01-01'),
      firstPublishedAt: new Date('2024-01-01'),
    })
    .returning({ id: pageTable.id })
  const revisions = await db
    .insert(contentTable)
    .values({ type: 'page', ownerId: rows[0]!.id, revisionNo: 1, status: 'published', body: [] })
    .returning({ id: contentTable.id })
  await db.update(pageTable).set({ publishedRevisionId: revisions[0]!.id }).where(eq(pageTable.id, rows[0]!.id))
}

beforeEach(async () => {
  clearRateLimits()
  await clearAllTables(db)
})

async function seedImage(overrides: Partial<typeof imageTable.$inferInsert> = {}) {
  const rows = await db
    .insert(imageTable)
    .values({
      storagePath: 'images/test.jpg',
      storageDriver: 's3',
      mimeType: 'image/jpeg',
      width: 100,
      height: 200,
      byteSize: 1234,
      thumbhash: 'abc123',
      ...overrides,
    })
    .returning({ id: imageTable.id })
  return rows[0]!.id
}

describe('imageRouter.resolveThumbhash', () => {
  it('throws TOO_MANY_REQUESTS when the rate limit is exceeded', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        resource: { windowSeconds: 60, maxAttempts: 1 },
      },
    })
    await tryResourceRateLimit('127.0.0.1')

    const ctx = makePublicCtx({ db })
    await expect(
      call(imageRouter.resolveThumbhash, { src: 'https://assets.example.com/images/test.jpg' }, { context: ctx }),
    ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' })
  })

  it('returns thumbhash, width, and height when image is found', async () => {
    await seedImage()
    const ctx = makePublicCtx({ db })
    const res = imageResolveThumbhashOutputSchema.parse(
      await call(imageRouter.resolveThumbhash, { src: 'https://assets.example.com/images/test.jpg' }, { context: ctx }),
    )
    expect(res.thumbhash).toBe('abc123')
    expect(res.width).toBe(100)
    expect(res.height).toBe(200)
  })

  it('returns nulls when image is not found', async () => {
    const ctx = makePublicCtx({ db })
    const res = imageResolveThumbhashOutputSchema.parse(
      await call(
        imageRouter.resolveThumbhash,
        { src: 'https://assets.example.com/images/missing.jpg' },
        { context: ctx },
      ),
    )
    expect(res.thumbhash).toBeNull()
    expect(res.width).toBeNull()
    expect(res.height).toBeNull()
  })
})

async function getOg(path: string, ifNoneMatch?: string, clientAddress?: string) {
  return requestResource(path, {
    db,
    ...(ifNoneMatch === undefined ? {} : { headers: { 'if-none-match': ifNoneMatch } }),
    ...(clientAddress === undefined ? {} : { clientAddress }),
  })
}

function calendarPath(year: string, time: string, theme: 'light' | 'dark'): string {
  const base = theme === 'dark' ? `/images/calendar/dark/${year}` : `/images/calendar/${year}`
  return `${base}/${time}.png`
}

describe('plain HTTP OG images', () => {
  beforeEach(() => {
    clearRateLimits()
    setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  })

  it('renders a real PNG for a live post slug', async () => {
    await seedLivePost('og-post')
    const res = await getOg('/images/og/og-post.png')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(res.headers.get('content-language')).toBeNull()
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('etag')).toMatch(/^"[0-9a-f]{32}"$/)
    const bytes = new Uint8Array(await res.arrayBuffer())
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47])
  })

  it('answers 304 with the og headers for a matching If-None-Match', async () => {
    await seedLivePost('og-post')
    const first = await getOg('/images/og/og-post.png')
    const etag = first.headers.get('etag')!
    const cached = await getOg('/images/og/og-post.png', etag)
    expect(cached.status).toBe(304)
    expect(cached.headers.get('etag')).toBe(etag)
    expect(cached.headers.get('content-type')).toBe('image/png')
    expect(cached.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(cached.headers.get('content-language')).toBeNull()
    expect(await cached.text()).toBe('')
  })

  it('re-renders the PNG when the If-None-Match names another representation', async () => {
    await seedLivePost('og-post')
    const answer = await getOg('/images/og/og-post.png', '"stale"')
    expect(answer.status).toBe(200)
    const bytes = new Uint8Array(await answer.arrayBuffer())
    expect(bytes.length).toBeGreaterThan(0)
  })

  it('renders a page OG image when no post matches', async () => {
    await seedLivePage('og-page')
    const answer = await getOg('/images/og/og-page.png')
    expect(answer.status).toBe(200)
  })

  it('renders the category variant only on the category scope', async () => {
    await db.insert(categoryTable).values({ name: 'Code', slug: 'code', description: '', cover: COVER_DATA_URI })
    const entity = await getOg('/images/og/cats/code.png')
    expect(entity.status).toBe(200)
    const withoutScope = await getOg('/images/og/code.png')
    expect(withoutScope.status).toBe(302)
    expect(withoutScope.headers.get('location')).toBe('https://example.com/images/open-graph.png')
    expect(withoutScope.headers.get('cache-control')).toBeNull()
  })

  it('answers the branding fallback redirect when no entity resolves', async () => {
    const answer = await getOg('/images/og/missing.png')
    expect(answer.status).toBe(302)
    expect(answer.headers.get('location')).toBe('https://example.com/images/open-graph.png')
    expect(answer.headers.get('cache-control')).toBeNull()
  })

  it('redirects a non-png filename to 404 rather than matching the route', async () => {
    const answer = await getOg('/images/og/.png')
    expect(answer.status).toBe(302)
  })

  it('counts og renders against the images bucket keyed on the visitor address', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      rateLimit: {
        ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!,
        resource: { windowSeconds: 60, maxAttempts: 1 },
      },
    })
    const first = await getOg('/images/og/missing.png')
    expect(first.status).toBe(302)
    const limited = await getOg('/images/og/missing.png')
    expect(limited.status).toBe(429)
    const otherVisitor = await getOg('/images/og/missing.png', undefined, '203.0.113.9')
    expect(otherVisitor.status).toBe(302)
  })
})

describe('plain HTTP calendar images', () => {
  beforeEach(async () => {
    clearRateLimits()
    setBlogSettingsBundleForTests(LOCAL_QUOTE_BUNDLE)
    await flushPendingCacheWrites()
    await wipeCache()
    wipeMemoryCache()
    resetCacheCounterMemo()
  })

  it('answers a 200 PNG with the revalidating cache profile and Content-Language', async () => {
    const res = await getOg(calendarPath('2026', '0617', 'light'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toBe('public, no-cache')
    expect(res.headers.get('content-language')).toBe('zh-CN')
    expect(res.headers.get('etag')).toMatch(/^"[0-9a-f]{32}"$/)
    const bytes = new Uint8Array(await res.arrayBuffer())
    expect(bytes.length).toBeGreaterThan(0)
  })

  it('answers 304 for a matching If-None-Match', async () => {
    const first = await getOg(calendarPath('2026', '0617', 'light'))
    const etag = first.headers.get('etag')!
    const cached = await getOg(calendarPath('2026', '0617', 'light'), etag)
    expect(cached.status).toBe(304)
    expect(cached.headers.get('etag')).toBe(etag)
    expect(cached.headers.get('content-type')).toBe('image/png')
    expect(cached.headers.get('cache-control')).toBe('public, no-cache')
    expect(cached.headers.get('content-language')).toBe('zh-CN')
  })

  it('keys light and dark independently', async () => {
    const light = await getOg(calendarPath('2026', '0617', 'light'))
    const dark = await getOg(calendarPath('2026', '0617', 'dark'))
    expect(light.status).toBe(200)
    expect(dark.status).toBe(200)
    expect(dark.headers.get('etag')).not.toBe(light.headers.get('etag'))
  })

  it.each([
    ['abcd', '0617'],
    ['2026', '1332'],
    ['2026', 'abcd'],
    ['1969', '0617'],
    ['2101', '0617'],
  ])('answers 404 for the malformed date %s/%s', async (year, time) => {
    const res = await getOg(calendarPath(year!, time!, 'light'))
    expect(res.status).toBe(404)
  })

  it('serves the window edges (1970 and 2100)', async () => {
    for (const year of ['1970', '2100']) {
      const answer = await getOg(calendarPath(year, '0617', 'light'))
      expect(answer.status).toBe(200)
    }
  })

  it('counts calendar renders against the images bucket', async () => {
    setBlogSettingsBundleForTests({
      ...LOCAL_QUOTE_BUNDLE,
      rateLimit: {
        ...LOCAL_QUOTE_BUNDLE.rateLimit!,
        resource: { windowSeconds: 60, maxAttempts: 1 },
      },
    })
    await getOg(calendarPath('2026', '0617', 'light'))
    const limited = await getOg(calendarPath('2026', '0617', 'light'))
    expect(limited.status).toBe(429)
  })
})

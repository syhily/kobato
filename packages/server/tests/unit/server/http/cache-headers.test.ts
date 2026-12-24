import { PUBLIC_REVALIDATED_CACHE_CONTROL } from '@kobato/api/floor/utils/etag'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { requestResource } from '@kobato/server/tests/utils/resource-http'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
})

describe('contract: cache-control on derived assets over plain HTTP', () => {
  it('sitemap.xml is revalidated, not max-age: a domain change must not be shadowed', async () => {
    const res = await requestResource('/sitemap.xml', { db })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, no-cache')
    expect(res.headers.get('content-type')).toBe('application/xml; charset=utf-8')
  })

  it('og image keeps a one-hour window and its miss fallback redirect is uncached', async () => {
    const { post: postTable } = await import('@kobato/db/sqlite/schema/post')
    const { content: contentTable } = await import('@kobato/db/sqlite/schema/content')
    const [row] = await db
      .insert(postTable)
      .values({
        slug: 'cache-og',
        title: 'Cache OG',
        summary: 's',
        cover:
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        published: true,
        publishedAt: new Date(),
        visible: true,
      })
      .returning({ id: postTable.id })
    const [rev] = await db
      .insert(contentTable)
      .values({ type: 'post', ownerId: row!.id, revisionNo: 1, status: 'published', body: [] })
      .returning({ id: contentTable.id })
    await db.update(postTable).set({ publishedRevisionId: rev!.id }).where(eq(postTable.id, row!.id))

    const hit = await requestResource('/images/og/cache-og.png', { db })
    expect(hit.status).toBe(200)
    expect(hit.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(hit.headers.get('content-language')).toBeNull()
    expect(hit.headers.get('x-content-type-options')).toBe('nosniff')

    const miss = await requestResource('/images/og/missing-cache-probe.png', { db })
    expect(miss.status).toBe(302)
    expect(miss.headers.get('cache-control')).toBeNull()
    expect(miss.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('avatar redirect and ok responses keep their cache profiles', async () => {
    const res = await requestResource('/images/avatar/abcdef0123456789abcdef.png', { db })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/images/default-avatar.png')
    expect(res.headers.get('cache-control')).toBeNull()
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('branding assets share the revalidating floor constant', async () => {
    const res = await requestResource('/favicon.svg')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe(PUBLIC_REVALIDATED_CACHE_CONTROL)
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })
})

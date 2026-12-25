import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { AppLocalization } from '@kobato/server/floor/settings/app-localization'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { post as postTable } from '@kobato/db/sqlite/schema/post'
import { postTag } from '@kobato/db/sqlite/schema/post-tag'
import { category as categoryTable, tag as tagTable } from '@kobato/db/sqlite/schema/taxonomy'
import { representationRevisionsFor } from '@kobato/server/floor/settings/representation-scopes'
import { resetRpcCacheStore } from '@kobato/server/infra/cache/rpc-store'
import { clearRateLimits } from '@kobato/server/infra/rate-limit'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { lexicalBodyWith, lexicalParagraph } from '@kobato/server/tests/utils/lexical'
import { makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { callRpc, parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const db = getTestDb()

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-08T04:00:00.000Z'))
  await clearAllTables(db)
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  clearRateLimits()
})

afterEach(() => {
  vi.useRealTimers()
})

const LOCALIZATION: AppLocalization = {
  locale: 'zh-CN',
  timeZone: 'Asia/Shanghai',
  timeFormat: 'yyyy-MM-dd',
  revision: 'test-boot:process-identity',
  revisions: representationRevisionsFor(TEST_BLOG_SETTINGS_BUNDLE),
}

const body: LexicalEditorState = lexicalBodyWith([lexicalParagraph('Listing body.')])

async function seedPost(
  opts: Partial<typeof postTable.$inferInsert> & { body?: LexicalEditorState } = {},
): Promise<number> {
  const { body: postBody, ...meta } = opts
  const rows = await db
    .insert(postTable)
    .values({
      slug: meta.slug ?? `post-${Math.random().toString(36).slice(2)}`,
      title: meta.title ?? 'Listing post',
      summary: meta.summary ?? 'react summary',
      published: meta.published ?? true,
      publishedAt: meta.publishedAt ?? new Date('2026-01-01'),
      firstPublishedAt: meta.firstPublishedAt ?? new Date('2026-01-01'),
      visible: meta.visible ?? true,
      ...meta,
    })
    .returning({ id: postTable.id })
  const postId = rows[0].id
  const revisions = await db
    .insert(contentTable)
    .values({ type: 'post', ownerId: postId, revisionNo: 1, status: 'published', body: postBody ?? body })
    .returning({ id: contentTable.id })
  await db.update(postTable).set({ publishedRevisionId: revisions[0].id }).where(eq(postTable.id, postId))
  return postId
}

async function seedCategory(name: string, slug: string): Promise<number> {
  const rows = await db.insert(categoryTable).values({ name, slug, cover: '' }).returning({ id: categoryTable.id })
  return rows[0].id
}

async function seedTag(name: string, slug: string): Promise<number> {
  const rows = await db.insert(tagTable).values({ name, slug }).returning({ id: tagTable.id })
  return rows[0].id
}

import { contentNotModifiedSignalSchema, contentRedirectSignalSchema } from '@kobato/api/floor/catalog/content-signals'

const listingReadSchema = z.union([
  contentNotModifiedSignalSchema,
  contentRedirectSignalSchema,
  z.looseObject({ pageNum: z.number(), totalPage: z.number(), listingNowIso: z.string().trim() }),
])

type ListingRead = z.output<typeof listingReadSchema>

async function readListing(
  path: string,
  input: { num?: string; keyword?: string; scope?: { type: 'tag' | 'category'; slug: string }; ifNoneMatch?: string },
  localization: AppLocalization = LOCALIZATION,
  settings?: BlogSettingsBundle | null,
): Promise<ListingRead> {
  const { ifNoneMatch, ...body } = input
  const res = await callRpc(
    path,
    body,
    makePublicCtx({ db, localization, ...(settings === undefined ? {} : { settings }) }),
    ifNoneMatch === undefined ? undefined : { 'If-None-Match': ifNoneMatch },
  )
  const json = await parseRpcJson(res, listingReadSchema)
  if ('kind' in json) {
    return json
  }
  const etag = res.headers.get('ETag')
  if (etag === null) {
    throw new Error(`expected ETag header for served listing ${path}`)
  }
  expect(etag).toBeTruthy()
  return json
}

async function firstEtag(path: string, input: Parameters<typeof readListing>[1]): Promise<string> {
  const { ifNoneMatch: _ignored, ...body } = input
  const res = await callRpc(path, body, makePublicCtx({ db, localization: LOCALIZATION }))
  const etag = res.headers.get('ETag')
  if (etag === null) {
    throw new Error(`expected ETag header for ${path}`)
  }
  return etag
}

function withPageSize(scope: 'posts' | 'search', size: number): BlogSettingsBundle {
  const content = TEST_BLOG_SETTINGS_BUNDLE.content!
  return {
    ...TEST_BLOG_SETTINGS_BUNDLE,
    content: { ...content, pagination: { ...content.pagination, [scope]: size } },
  }
}

function changedListingRevision(): AppLocalization {
  return {
    ...LOCALIZATION,
    revisions: { ...LOCALIZATION.revisions, listing: 'listing-generation-other' },
  }
}

function expectListingPage(result: ListingRead): { pageNum: number; totalPage: number } {
  if ('kind' in result) {
    throw new Error(`expected served listing DTO, received ${String(result.kind)}`)
  }
  return result
}

describe('listing representation ETags — same representation', () => {
  it('home page 1 answers not-modified on a repeat request', async () => {
    await seedPost({ slug: 'one' })
    await seedPost({ slug: 'two' })

    const etag = await firstEtag('/public/content/home', {})
    const repeated = await readListing('/public/content/home', { ifNoneMatch: etag })
    expect(repeated).toEqual({ kind: 'not-modified', etag })
  })

  it('home page 2 answers not-modified on a repeat request', async () => {
    for (let i = 0; i < 10; i++) {
      await seedPost({ slug: `p-${i}`, firstPublishedAt: new Date(Date.UTC(2026, 0, i + 1)) })
    }

    expect(expectListingPage(await readListing('/public/content/home', { num: '2' })).pageNum).toBe(2)
    const etag = await firstEtag('/public/content/home', { num: '2' })
    expect(await readListing('/public/content/home', { num: '2', ifNoneMatch: etag })).toEqual({
      kind: 'not-modified',
      etag,
    })
  })

  it('search answers not-modified on a repeat request', async () => {
    await seedPost({ slug: 'searchable', title: 'react notes' })

    const etag = await firstEtag('/public/content/search', { keyword: 'react' })
    expect(await readListing('/public/content/search', { keyword: 'react', ifNoneMatch: etag })).toEqual({
      kind: 'not-modified',
      etag,
    })
  })

  it('category and tag listings answer not-modified on a repeat request', async () => {
    const categoryId = await seedCategory('general', 'general')
    const tagId = await seedTag('typescript', 'typescript')
    const postId = await seedPost({ slug: 'tagged', categoryId })
    await db.insert(postTag).values({ postId, tagId })

    const catInput = { scope: { type: 'category' as const, slug: 'general' } }
    const catEtag = await firstEtag('/public/content/posts/list', catInput)
    expect(await readListing('/public/content/posts/list', { ...catInput, ifNoneMatch: catEtag })).toEqual({
      kind: 'not-modified',
      etag: catEtag,
    })

    const tagInput = { scope: { type: 'tag' as const, slug: 'typescript' } }
    const tagEtag = await firstEtag('/public/content/posts/list', tagInput)
    expect(await readListing('/public/content/posts/list', { ...tagInput, ifNoneMatch: tagEtag })).toEqual({
      kind: 'not-modified',
      etag: tagEtag,
    })
  })

  it('archives answers not-modified on a repeat request', async () => {
    await seedPost({ slug: 'archived' })

    const etag = await firstEtag('/public/content/archives', {})
    expect(await readListing('/public/content/archives', { ifNoneMatch: etag })).toEqual({
      kind: 'not-modified',
      etag,
    })
  })

  it('categories list answers not-modified on a repeat request', async () => {
    await seedCategory('general', 'general')

    const etag = await firstEtag('/public/content/categories/list', {})
    expect(await readListing('/public/content/categories/list', { ifNoneMatch: etag })).toEqual({
      kind: 'not-modified',
      etag,
    })
  })
})

describe('listing representation ETags — a changed representation is served', () => {
  it('a new visible post invalidates the old home tag', async () => {
    await seedPost({ slug: 'first' })
    const baseEtag = await firstEtag('/public/content/home', {})

    await seedPost({ slug: 'second', firstPublishedAt: new Date('2026-02-01') })
    resetRpcCacheStore()
    const res = await callRpc('/public/content/home', {}, makePublicCtx({ db, localization: LOCALIZATION }), {
      'If-None-Match': baseEtag,
    })
    const after = await parseRpcJson(res, listingReadSchema)
    expect('kind' in after && after.kind === 'not-modified').toBe(false)
    expect(res.headers.get('ETag')).not.toBe(baseEtag)
  })

  it('a locale change invalidates the old listing tag', async () => {
    await seedPost({ slug: 'first' })
    const baseEtag = await firstEtag('/public/content/home', {})

    const res = await callRpc(
      '/public/content/home',
      {},
      makePublicCtx({ db, localization: { ...LOCALIZATION, locale: 'en-US' } }),
      { 'If-None-Match': baseEtag },
    )
    expect('kind' in (await parseRpcJson(res, listingReadSchema))).toBe(false)
    expect(res.headers.get('ETag')).not.toBe(baseEtag)
  })

  it('a listing-generation change invalidates the old tag', async () => {
    await seedPost({ slug: 'first' })
    const baseEtag = await firstEtag('/public/content/home', {})

    const res = await callRpc(
      '/public/content/home',
      {},
      makePublicCtx({ db, localization: changedListingRevision() }),
      { 'If-None-Match': baseEtag },
    )
    expect('kind' in (await parseRpcJson(res, listingReadSchema))).toBe(false)
    expect(res.headers.get('ETag')).not.toBe(baseEtag)
  })

  it('a category rename invalidates the old category tag', async () => {
    const categoryId = await seedCategory('general', 'general')
    await seedPost({ slug: 'tagged', categoryId })
    const scope = { scope: { type: 'category' as const, slug: 'general' } }
    const baseEtag = await firstEtag('/public/content/posts/list', scope)

    await db.update(categoryTable).set({ name: 'renamed' }).where(eq(categoryTable.id, categoryId))
    resetRpcCacheStore()
    const res = await callRpc('/public/content/posts/list', scope, makePublicCtx({ db, localization: LOCALIZATION }), {
      'If-None-Match': baseEtag,
    })
    expect('kind' in (await parseRpcJson(res, listingReadSchema))).toBe(false)
    expect(res.headers.get('ETag')).not.toBe(baseEtag)
  })
})

describe('listing representation ETags — site midnight and pinned settings', () => {
  it('rotates exactly at the site-zone midnight (body and tag stay in step)', async () => {
    await seedPost({ slug: 'one' })

    vi.setSystemTime(new Date('2026-11-08T15:59:59.000Z'))
    const beforeEtag = await firstEtag('/public/content/home', {})

    vi.setSystemTime(new Date('2026-11-08T16:00:01.000Z'))
    const after = expectListingPage(await readListing('/public/content/home', { ifNoneMatch: beforeEtag }))
    expect(after.pageNum).toBe(1)
  })

  it('search takes its page size from the pinned settings capture', async () => {
    for (let i = 0; i < 8; i++) {
      await seedPost({ slug: `search-${i}`, title: 'react notes' })
    }

    const listing = expectListingPage(
      await readListing('/public/content/search', { keyword: 'react' }, LOCALIZATION, withPageSize('search', 3)),
    )
    expect(listing.totalPage).toBe(3)
  })

  it('scoped listings take their page size from the pinned settings capture', async () => {
    const categoryId = await seedCategory('general', 'general')
    for (let i = 0; i < 13; i++) {
      await seedPost({
        slug: `cat-${i}`,
        categoryId,
        firstPublishedAt: new Date(Date.UTC(2026, 0, i + 1)),
      })
    }

    const listing = expectListingPage(
      await readListing(
        '/public/content/posts/list',
        { scope: { type: 'category', slug: 'general' } },
        LOCALIZATION,
        withPageSize('posts', 4),
      ),
    )
    expect(listing.totalPage).toBe(4)
  })
})

describe('listing representation ETags — redirects and page views', () => {
  it('keeps the pagination redirect even when a matching tag is carried', async () => {
    await seedPost({ slug: 'only' })
    const baseEtag = await firstEtag('/public/content/home', {})

    expect(await readListing('/public/content/home', { num: '9999', ifNoneMatch: baseEtag })).toMatchObject({
      kind: 'redirect',
      status: 302,
    })
  })

  it('does not record a page view for a 304, but does for a served listing', async () => {
    const { servePublicRead } = await import('@kobato/server/http/pipelines/public-read')
    const tracked: string[] = []
    const ctx = makePublicCtx({ db, localization: LOCALIZATION, settings: TEST_BLOG_SETTINGS_BUNDLE })
    const track: Parameters<typeof servePublicRead>[3] = (_facts, target) => {
      tracked.push(target?.ownerId.toString() ?? 'none')
      return null
    }

    ctx.request = new Request('http://localhost/rpc/public/content/home')
    await expect(
      servePublicRead(
        ctx,
        undefined,
        async () => ({ etag: '"etag-v1"', target: { type: 'post', ownerId: 1 }, payload: { ok: true } }),
        track,
      ),
    ).resolves.toEqual({ ok: true })

    ctx.request = new Request('http://localhost/rpc/public/content/home')
    await expect(
      servePublicRead(
        ctx,
        '"etag-v1"',
        async () => ({ etag: '"etag-v1"', target: { type: 'post', ownerId: 1 }, payload: { ok: true } }),
        track,
      ),
    ).resolves.toEqual({ kind: 'not-modified', etag: '"etag-v1"' })

    ctx.request = new Request('http://localhost/rpc/public/content/home')
    await expect(
      servePublicRead(
        ctx,
        undefined,
        async () => ({ etag: '"etag-v2"', target: { type: 'post', ownerId: 2 }, payload: { ok: true } }),
        track,
      ),
    ).resolves.toEqual({ ok: true })

    expect(tracked).toEqual(['1', '2'])
  })
})

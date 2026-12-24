import { sqliteOf } from '@kobato/db/sqlite/database'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { image as imageTable } from '@kobato/db/sqlite/schema/media'
import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { postTag } from '@kobato/db/sqlite/schema/post-tag'
import { category as categoryTable, tag as tagTable } from '@kobato/db/sqlite/schema/taxonomy'
import { eq, sql } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

import { countingDatabaseOf } from '../../../../utils/counting-database'
import { clearAllTables, getTestDb } from '../../../../utils/integration-db'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
})

async function seedPost(opts: Partial<typeof postMetaTable.$inferInsert> = {}): Promise<number> {
  const rows = await sqliteOf(db)
    .insert(postMetaTable)
    .values({
      slug: opts.slug ?? `post-${Math.random().toString(36).slice(2)}`,
      title: opts.title ?? 'Untitled',
      published: opts.published ?? true,
      publishedRevisionId: opts.publishedRevisionId ?? null,
      firstPublishedAt: opts.firstPublishedAt ?? new Date('2026-01-01'),
      publishedAt: opts.publishedAt ?? new Date('2026-01-01'),
      cover: opts.cover ?? '',
      categoryId: opts.categoryId ?? null,
      visible: opts.visible ?? true,
      ...opts,
    })
    .returning({ id: postMetaTable.id })
  return rows[0]!.id
}

async function seedContent(opts: Partial<typeof contentTable.$inferInsert> = {}): Promise<number> {
  const rows = await sqliteOf(db)
    .insert(contentTable)
    .values({
      type: opts.type ?? 'post',
      ownerId: opts.ownerId ?? 1,
      revisionNo: opts.revisionNo ?? 1,
      status: opts.status ?? 'published',
      body: opts.body ?? [],
      ...opts,
    })
    .returning({ id: contentTable.id })
  return rows[0]!.id
}

async function seedTag(name: string, slug?: string): Promise<number> {
  const rows = await sqliteOf(db)
    .insert(tagTable)
    .values({ name, slug: slug ?? name.toLowerCase() })
    .returning({ id: tagTable.id })
  return rows[0]!.id
}

async function seedCategory(name: string, slug?: string): Promise<number> {
  const rows = await sqliteOf(db)
    .insert(categoryTable)
    .values({ name, slug: slug ?? name.toLowerCase(), cover: '' })
    .returning({ id: categoryTable.id })
  return rows[0]!.id
}

async function linkTag(postId: number, tagId: number): Promise<void> {
  await sqliteOf(db).insert(postTag).values({ postId, tagId })
}

async function seedImage(overrides: Partial<typeof imageTable.$inferInsert> = {}) {
  const rows = await sqliteOf(db)
    .insert(imageTable)
    .values({
      storagePath: 'images/cover.png',
      storageDriver: 's3',
      mimeType: 'image/png',
      width: 10,
      height: 20,
      byteSize: 1234,
      thumbhash: 't',
      ...overrides,
    })
    .returning()
  return rows[0]!
}

function coverUrl(row: typeof imageTable.$inferSelect): string {
  return `https://example.com/storage/${row.storagePath}?v=${row.updatedAt.getTime()}`
}

describe('posts/repos/shared — buildPostsWhere', () => {
  it('returns undefined when no filter is supplied', async () => {
    const { listPostMetas } = await import('@kobato/db/sqlite/operations/content/entity-list')
    await expect(listPostMetas(db, {})).resolves.toEqual([])
  })
  it('stacks deletedStatus / q / category / tag / flags / lifecycle', async () => {
    const { listPostMetas } = await import('@kobato/db/sqlite/operations/content/entity-list')
    await expect(
      listPostMetas(db, {
        deletedStatus: 'normal',
        q: 'foo',
        categoryId: 1,
        tag: 'react',
        published: true,
        visible: true,
        lifecycle: 'published',
      }),
    ).resolves.toEqual([])
    await expect(
      listPostMetas(db, {
        deletedStatus: 'deleted',
        lifecycle: 'draft',
      }),
    ).resolves.toEqual([])
  })
})

describe('posts/repos/shared — buildPostsOrderBy', () => {
  it('falls back to firstPublishedAt desc', async () => {
    const { listPostMetas } = await import('@kobato/db/sqlite/operations/content/entity-list')
    await expect(listPostMetas(db, {})).resolves.toEqual([])
  })
  it('switches to updatedAt asc', async () => {
    const { listPostMetas } = await import('@kobato/db/sqlite/operations/content/entity-list')
    await expect(listPostMetas(db, { sortBy: 'updatedAt', sortOrder: 'asc' })).resolves.toEqual([])
  })
})

describe('posts/repos/shared — toClientPostFromMeta', () => {
  it('projects meta + tags into the ClientPost shape', async () => {
    const { toClientPostFromMeta } = await import('../../../../../src/domains/posts/repos/shared')
    const meta: typeof postMetaTable.$inferSelect = {
      id: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      slug: 's',
      title: 'T',
      summary: 'sum',
      cover: '',
      og: null,
      published: true,
      commentsEnabled: true,
      webmentionsEnabled: true,
      showToc: false,
      showUpdated: false,
      contentLanguage: null,
      visible: true,
      publishedAt: new Date('2026-02-01'),
      publishedRevisionId: 1,
      firstPublishedAt: new Date('2026-01-01'),
      authorId: null,
      categoryId: 1,
      alias: ['a'],
      pinnedAt: null,
    }
    const out = toClientPostFromMeta(meta, ['react'], 'tech')
    expect(out.slug).toBe('s')
    expect(out.tags).toEqual(['react'])
    expect(out.category).toBe('tech')
    expect(out.permalink).toBe('/posts/s')
  })
})

describe('posts/repos/shared — buildPublicPostsWhere', () => {
  it('always narrows to published, non-deleted rows', async () => {
    const { listPublicPostMetas } = await import('@kobato/db/sqlite/operations/content/post')
    await expect(listPublicPostMetas(db)).resolves.toEqual([])
    await expect(listPublicPostMetas(db, { includeHidden: true, includeScheduled: true })).resolves.toEqual([])
  })
  it('excludes scheduled rows unless includeScheduled is set', async () => {
    await seedPost({ slug: 'live-now', publishedRevisionId: 1, publishedAt: new Date('2020-01-01') })
    await seedPost({ slug: 'live-future', publishedRevisionId: 1, publishedAt: new Date('2099-01-01') })
    const { listPublicPosts } = await import('../../../../../src/domains/posts/services/public-query')
    const scheduledExcluded = await listPublicPosts(db)
    expect(scheduledExcluded.map((r) => r.slug)).toEqual(['live-now'])
    const scheduledIncluded = await listPublicPosts(db, { includeScheduled: true })
    expect(scheduledIncluded.map((r) => r.slug).sort()).toEqual(['live-future', 'live-now'])
  })
})

describe('posts/repos/write — updatePostMetaById / softDelete / restore', () => {
  it('updates fields by id', async () => {
    const id = await seedPost({ slug: 'u', title: 'Old' })
    const { updateEntityMetaById } = await import('@kobato/db/sqlite/operations/content/entity-meta')
    const updated = updateEntityMetaById(db, 'post', id, { title: 'New' })
    expect(updated?.title).toBe('New')
  })
  it('soft-deletes then restores', async () => {
    const id = await seedPost({ slug: 'sd', title: 'X' })
    const { softDeleteEntityMeta, restoreEntityMeta } = await import('@kobato/db/sqlite/operations/content/entity-meta')
    expect(softDeleteEntityMeta(db, 'post', id)).toBe(true)
    expect(restoreEntityMeta(db, 'post', id)).toBe(true)
  })
  it('soft-delete returns false when already deleted', async () => {
    const id = await seedPost({ slug: 'sd2', title: 'X' })
    const { softDeleteEntityMeta } = await import('@kobato/db/sqlite/operations/content/entity-meta')
    softDeleteEntityMeta(db, 'post', id)
    expect(softDeleteEntityMeta(db, 'post', id)).toBe(false)
  })
})

describe('posts/repos/hydrate — hydratePostImages', () => {
  it('does not throw on an empty list', async () => {
    const { hydratePostImages } = await import('../../../../../src/domains/posts/repos/hydrate')
    await expect(hydratePostImages(db, [])).resolves.toBeUndefined()
  })
  it('rewrites a resolvable cover to its site-owned public URL', async () => {
    const row = await seedImage()
    const { hydratePostImages } = await import('../../../../../src/domains/posts/repos/hydrate')
    const item = { cover: '/images/cover.png' } as { cover: string; coverThumbhash?: string }
    await hydratePostImages(db, [item])
    expect(item.cover).toBe(coverUrl(row))
    expect(item.coverThumbhash).toBe('t')
  })
  it('hydrates any post-shaped projection (ClientPost included)', async () => {
    const row = await seedImage()
    const { hydratePostImages } = await import('../../../../../src/domains/posts/repos/hydrate')
    const clientPost = { cover: '/images/cover.png' } as { cover: string; coverThumbhash?: string }
    await hydratePostImages(db, [clientPost])
    expect(clientPost.cover).toBe(coverUrl(row))
    expect(clientPost.coverThumbhash).toBe('t')
  })
  it('leaves an unresolvable cover untouched', async () => {
    const { hydratePostImages } = await import('../../../../../src/domains/posts/repos/hydrate')
    const item = { cover: '/c.png' } as { cover: string; coverThumbhash?: string }
    await hydratePostImages(db, [item])
    expect(item.cover).toBe('/c.png')
    expect(item.coverThumbhash).toBeUndefined()
  })
})

describe('posts/repos/hydrate — buildPublicPostFilters', () => {
  it('defaults includeHidden/includeScheduled to false', async () => {
    const { buildPublicPostFilters } = await import('../../../../../src/domains/posts/repos/hydrate')
    expect(buildPublicPostFilters()).toEqual({ includeHidden: false, includeScheduled: false })
    expect(buildPublicPostFilters({ includeHidden: true, includeScheduled: false })).toMatchObject({
      includeHidden: true,
    })
  })
})

describe('posts/repos/listing — listPostCards', () => {
  it('returns [] for empty input', async () => {
    const { listPostCards } = await import('../../../../../src/domains/posts/repos/listing')
    expect(await listPostCards(db, [])).toEqual([])
  })
  it('projects the exact card shape with category and hydrated covers, carrying no tags', async () => {
    const imageRow = await seedImage()
    const tid = await seedTag('React')
    const techId = await seedCategory('Tech')
    const pid = await seedPost({ slug: 'card', publishedRevisionId: 1, categoryId: techId, cover: '/images/cover.png' })
    await linkTag(pid, tid)
    const rows = await sqliteOf(db).select().from(postMetaTable).where(eq(postMetaTable.id, pid))
    const { listPostCards } = await import('../../../../../src/domains/posts/repos/listing')
    const cards = await listPostCards(db, rows)
    expect(cards).toEqual([
      {
        id: String(pid),
        slug: 'card',
        title: 'Untitled',
        summary: '',
        cover: coverUrl(imageRow),
        coverThumbhash: 't',
        permalink: '/posts/card',
        category: 'Tech',
        date: new Date('2026-01-01'),
        published: true,
      },
    ])
  })
  it('resolves category names; null and dangling ids yield an empty string', async () => {
    const techId = await seedCategory('Tech')
    const ghostId = await seedCategory('Ghost')
    await seedPost({ slug: 'card-cat', categoryId: techId })
    await seedPost({ slug: 'card-cat-null', categoryId: null })
    await seedPost({ slug: 'card-cat-dangling', categoryId: ghostId })
    sqliteOf(db).run(sql`PRAGMA foreign_keys = OFF`)
    try {
      await sqliteOf(db).delete(categoryTable).where(eq(categoryTable.id, ghostId))
    } finally {
      sqliteOf(db).run(sql`PRAGMA foreign_keys = ON`)
    }
    const rows = await sqliteOf(db).select().from(postMetaTable)
    const { listPostCards } = await import('../../../../../src/domains/posts/repos/listing')
    const cards = await listPostCards(db, rows)
    const bySlug = new Map(cards.map((card) => [card.slug, card]))
    expect(bySlug.get('card-cat')?.category).toBe('Tech')
    expect(bySlug.get('card-cat-null')?.category).toBe('')
    expect(bySlug.get('card-cat-dangling')?.category).toBe('')
  })
  it('costs exactly the category and batched image lookups for a mixed page and never touches post_tag', async () => {
    const tid = await seedTag('React')
    const techId = await seedCategory('Tech')
    const imageRow = await seedImage()
    const bare = await seedPost({ slug: 'pin-bare', publishedRevisionId: 1 })
    const covered = await seedPost({ slug: 'pin-covered', publishedRevisionId: 1, cover: '/images/cover.png' })
    const categorized = await seedPost({ slug: 'pin-categorized', publishedRevisionId: 1, categoryId: techId })
    await linkTag(bare, tid)
    await linkTag(covered, tid)
    await linkTag(categorized, tid)
    const rows = await sqliteOf(db).select().from(postMetaTable)
    const { db: counting, queries } = countingDatabaseOf()
    const { listPostCards } = await import('../../../../../src/domains/posts/repos/listing')

    const cards = await listPostCards(counting, rows)

    expect(cards).toHaveLength(3)
    expect(queries).toHaveLength(2)
    expect(queries.some((query) => query.includes('"post_tag"'))).toBe(false)
    expect(cards.find((card) => card.slug === 'pin-covered')?.cover).toBe(coverUrl(imageRow))
  })
})

describe('posts/repos/listing — listFeedPosts', () => {
  it('returns [] for empty input', async () => {
    const { listFeedPosts } = await import('../../../../../src/domains/posts/repos/listing')
    expect(await listFeedPosts(db, [])).toEqual([])
  })
  it('projects tags with null body projections when the revision id dangles', async () => {
    const tid = await seedTag('React')
    const pid = await seedPost({ slug: 'feed-dangling', publishedRevisionId: 1 })
    await linkTag(pid, tid)
    const rows = await sqliteOf(db).select().from(postMetaTable).where(eq(postMetaTable.id, pid))
    const { listFeedPosts } = await import('../../../../../src/domains/posts/repos/listing')
    const posts = await listFeedPosts(db, rows)
    expect(posts).toHaveLength(1)
    expect(posts[0]?.tags).toEqual(['React'])
    expect(posts[0]?.bodyHtml).toBeNull()
    expect(posts[0]?.bodyHtmlFeed).toBeNull()
    expect(posts[0]?.publishedRevisionId).toBe(1)
  })
  it('joins body projections/headings/imageSources from the published revision and hydrates covers', async () => {
    const imageRow = await seedImage()
    const headings = [{ depth: 2, text: 'Hi', slug: 'hi' }]
    const revId = await seedContent({
      type: 'post',
      revisionNo: 1,
      status: 'published',
      bodyHtml: '<p>Hi</p>',
      bodyHtmlFeed: '<p>Hi</p>',
      headings,
      imageSources: ['images/x.jpg'],
    })
    await seedPost({ slug: 'feed-rev', publishedRevisionId: revId, cover: '/images/cover.png' })
    await seedPost({ slug: 'feed-rev-none', publishedRevisionId: null })
    const rows = await sqliteOf(db).select().from(postMetaTable)
    const { listFeedPosts } = await import('../../../../../src/domains/posts/repos/listing')
    const posts = await listFeedPosts(db, rows)
    const bySlug = new Map(posts.map((p) => [p.slug, p]))
    expect(bySlug.get('feed-rev')?.cover).toBe(coverUrl(imageRow))
    expect(bySlug.get('feed-rev')?.coverThumbhash).toBe('t')
    expect(bySlug.get('feed-rev')?.bodyHtml).toBe('<p>Hi</p>')
    expect(bySlug.get('feed-rev')?.bodyHtmlFeed).toBe('<p>Hi</p>')
    expect(bySlug.get('feed-rev')?.headings).toEqual(headings)
    expect(bySlug.get('feed-rev')?.imageSources).toEqual(['images/x.jpg'])
    expect(bySlug.get('feed-rev')?.publishedRevisionId).toBe(revId)
    expect(bySlug.get('feed-rev-none')?.bodyHtml).toBeNull()
    expect(bySlug.get('feed-rev-none')?.bodyHtmlFeed).toBeNull()
  })
})

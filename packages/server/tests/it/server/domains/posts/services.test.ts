import type { SidebarSettings } from '@kobato/api/floor/settings/types'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { sqliteOf } from '@kobato/db/sqlite/database'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { postTag } from '@kobato/db/sqlite/schema/post-tag'
import { category as categoryTable, tag as tagTable } from '@kobato/db/sqlite/schema/taxonomy'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { SidebarSelection } from '../../../../../src/domains/posts/services/featured'

import { countingDatabaseOf } from '../../../../utils/counting-database'
import { clearAllTables, getTestDb } from '../../../../utils/integration-db'
import { emptyLexicalBody, lexicalBodyWith, lexicalParagraph, stubMusicResolver } from '../../../../utils/lexical'
import '../../../../../src/render/warmup/content-cache'
import { adminUser } from '../../../../utils/session'

const db = getTestDb()

function sidebarWithRecentPosts(count: number): SidebarSettings {
  const sidebar = TEST_BLOG_SETTINGS_BUNDLE.sidebar!
  return {
    sidebar: {
      ...sidebar.sidebar,
      widgets: sidebar.sidebar.widgets.map((widget) =>
        widget.type === 'recentPosts' ? Object.assign({}, widget, { count }) : widget,
      ),
    },
  }
}

function sidebarSelection(seed = 'post:1|2026-11-08|1', count = 5): SidebarSelection {
  return { settings: sidebarWithRecentPosts(count), seed }
}

beforeEach(async () => {
  await clearAllTables(db)
  vi.clearAllMocks()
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

async function seedCategory(name: string, slug?: string): Promise<number> {
  const rows = await sqliteOf(db)
    .insert(categoryTable)
    .values({ name, slug: slug ?? name.toLowerCase(), cover: '' })
    .returning({ id: categoryTable.id })
  return rows[0]!.id
}

async function seedTag(name: string, slug?: string): Promise<number> {
  const rows = await sqliteOf(db)
    .insert(tagTable)
    .values({ name, slug: slug ?? name.toLowerCase() })
    .returning({ id: tagTable.id })
  return rows[0]!.id
}

async function linkTag(postId: number, tagId: number): Promise<void> {
  await sqliteOf(db).insert(postTag).values({ postId, tagId })
}

describe('posts/services/admin-query — listPostsForAdmin', () => {
  it('returns an empty result when there are no posts', async () => {
    const { listPostsForAdmin } = await import('../../../../../src/domains/posts/services/admin-query')
    const r = await listPostsForAdmin(db, {})
    expect(r.posts).toEqual([])
    expect(r.total).toBe(0)
  })
  it('returns posts + total', async () => {
    await seedPost({ slug: 'a', publishedRevisionId: 1 })
    await seedPost({ slug: 'b', publishedRevisionId: 1 })
    const { listPostsForAdmin } = await import('../../../../../src/domains/posts/services/admin-query')
    const r = await listPostsForAdmin(db, { offset: 0, limit: 10 })
    expect(r.total).toBe(2)
    expect(r.posts).toHaveLength(2)
  })
  it('filters by lifecycle=draft', async () => {
    await seedPost({ slug: 'pub', published: true, publishedRevisionId: 1 })
    await seedPost({ slug: 'drf', published: false })
    const { listPostsForAdmin } = await import('../../../../../src/domains/posts/services/admin-query')
    const r = await listPostsForAdmin(db, { lifecycle: 'draft' })
    expect(r.total).toBe(1)
  })
})

describe('posts/services/admin-query — getPostDetailForAdmin', () => {
  it('throws NOT_FOUND when the post does not exist', async () => {
    const { getPostDetailForAdmin } = await import('../../../../../src/domains/posts/services/admin-query')
    await expect(getPostDetailForAdmin(db, 9999)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
  it('returns the post with revision + tags', async () => {
    const revId = await seedContent({ type: 'post', revisionNo: 1, status: 'published', body: emptyLexicalBody() })
    const pid = await seedPost({ slug: 'det', publishedRevisionId: revId })
    const { getPostDetailForAdmin } = await import('../../../../../src/domains/posts/services/admin-query')
    const r = await getPostDetailForAdmin(db, pid)
    expect(r?.post.slug).toBe('det')
  })
})

describe('posts/services/admin-query — listRevisionsForAdmin', () => {
  it('returns the revisions attached to a post', async () => {
    const pid = await seedPost({ slug: 'rev' })
    await seedContent({ type: 'post', ownerId: pid, revisionNo: 1, status: 'draft', body: emptyLexicalBody() })
    await seedContent({ type: 'post', ownerId: pid, revisionNo: 2, status: 'published', body: emptyLexicalBody() })
    const { postAdminQuery } = await import('../../../../../src/domains/posts/services/admin-query')
    const rows = await postAdminQuery.listRevisionsForAdmin(db, pid)
    expect(rows).toHaveLength(2)
  })
})

describe('content/lifecycle (post adapter) — loadDraftPreviewBySlug', () => {
  it('returns null when the slug does not exist', async () => {
    const { loadDraftPreviewBySlug } = await import('../../../../../src/domains/content/lifecycle')
    const { postLifecycleAdapter } = await import('../../../../../src/domains/posts/descriptor')
    expect(await loadDraftPreviewBySlug(db, postLifecycleAdapter, 'nope', adminUser())).toBeNull()
  })
  it('returns the published revision when no draft exists', async () => {
    const revId = await seedContent({ type: 'post', revisionNo: 1, status: 'published' })
    await seedPost({ slug: 'prev', publishedRevisionId: revId })
    const { loadDraftPreviewBySlug } = await import('../../../../../src/domains/content/lifecycle')
    const { postLifecycleAdapter } = await import('../../../../../src/domains/posts/descriptor')
    const r = await loadDraftPreviewBySlug(db, postLifecycleAdapter, 'prev', adminUser())
    expect(r?.preview.slug).toBe('prev')
    expect(r?.hasNewerDraft).toBe(false)
  })
  it('returns the draft when one exists', async () => {
    const pid = await seedPost({ slug: 'dr', publishedRevisionId: null })
    await seedContent({ type: 'post', ownerId: pid, revisionNo: 1, status: 'draft' })
    const { loadDraftPreviewBySlug } = await import('../../../../../src/domains/content/lifecycle')
    const { postLifecycleAdapter } = await import('../../../../../src/domains/posts/descriptor')
    const r = await loadDraftPreviewBySlug(db, postLifecycleAdapter, 'dr', adminUser())
    expect(r?.hasNewerDraft).toBe(true)
  })
})

describe('posts/services/search-reindex — reindexSearchBatch', () => {
  it('returns processed=0 when no posts match', async () => {
    const { reindexSearchBatch } = await import('../../../../../src/domains/posts/services/search-reindex')
    const r = await reindexSearchBatch(db)
    expect(r.processed).toBe(0)
    expect(r.total).toBe(0)
  })
  it('indexes published posts with a valid revision', async () => {
    const revId = await seedContent({
      type: 'post',
      revisionNo: 1,
      status: 'published',
      body: emptyLexicalBody(),
      bodyText: 'hi',
    })
    await seedPost({ slug: 'idx', publishedRevisionId: revId })
    const { reindexSearchBatch } = await import('../../../../../src/domains/posts/services/search-reindex')
    const r = await reindexSearchBatch(db)
    expect(r.processed).toBe(1)
    expect(r.failed).toBe(0)
  })
  it('counts legacy pre-Lexical array bodies as failed (the backfill re-derives them)', async () => {
    const revId = await seedContent({
      type: 'post',
      revisionNo: 1,
      status: 'published',
      body: [
        {
          _type: 'block',
          _key: 'b1',
          style: 'normal',
          children: [{ _type: 'span', _key: 's1', text: 'hi', marks: [] }],
        },
      ],
    })
    await seedPost({ slug: 'idx-legacy', publishedRevisionId: revId })
    const { reindexSearchBatch } = await import('../../../../../src/domains/posts/services/search-reindex')
    const r = await reindexSearchBatch(db)
    expect(r.processed).toBe(0)
    expect(r.failed).toBe(1)
  })
  it('respects batchSize for pagination', async () => {
    const revId = await seedContent({
      type: 'post',
      revisionNo: 1,
      status: 'published',
      body: emptyLexicalBody(),
      bodyText: '',
    })
    await seedPost({ slug: 'a', publishedRevisionId: revId })
    await seedPost({ slug: 'b', publishedRevisionId: revId })
    const { reindexSearchBatch } = await import('../../../../../src/domains/posts/services/search-reindex')
    const r = await reindexSearchBatch(db, { batchSize: 1, offset: 0 })
    expect(r.processed).toBe(1)
    expect(r.total).toBe(2)
    expect(r.nextOffset).toBe(1)
  })
})

describe('posts/descriptor — postMutations.create', () => {
  it('creates a new draft post with slug derived from title', async () => {
    const { postMutations } = await import('../../../../../src/domains/posts/descriptor')
    const dto = await postMutations.create(db, { title: 'Hello World' }, null)
    expect(dto.slug).toBe('hello-world')
    expect(dto.published).toBe(false)
  })
  it('throws CONFLICT on duplicate slug', async () => {
    await seedPost({ slug: 'taken' })
    const { postMutations } = await import('../../../../../src/domains/posts/descriptor')
    await expect(postMutations.create(db, { title: 'Taken' }, null)).rejects.toMatchObject({
      code: 'CONFLICT',
    })
  })
})

describe('posts/descriptor — postMutations.update', () => {
  it('updates title and slug together', async () => {
    const { postMutations } = await import('../../../../../src/domains/posts/descriptor')
    const created = await postMutations.create(db, { title: 'Old Title' }, null)
    const dto = await postMutations.update(db, { id: Number(created.id), title: 'New Title' })
    expect(dto.title).toBe('New Title')
    expect(dto.slug).toBe('new-title')
  })
})

describe('posts/descriptor — postMutations.remove / postMutations.restore / postMutations.unpublish', () => {
  it('soft-deletes a post', async () => {
    const { postMutations } = await import('../../../../../src/domains/posts/descriptor')
    const created = await postMutations.create(db, { title: 'To Delete' }, null)
    const r = await postMutations.remove(db, Number(created.id))
    expect(r.deleted).toBe(true)
  })
  it('restores a soft-deleted post', async () => {
    const { postMutations } = await import('../../../../../src/domains/posts/descriptor')
    const created = await postMutations.create(db, { title: 'To Restore' }, null)
    await postMutations.remove(db, Number(created.id))
    const r = await postMutations.restore(db, Number(created.id))
    expect(r.restored).toBe(true)
  })
  it('unpublishes a published post', async () => {
    const { postMutations } = await import('../../../../../src/domains/posts/descriptor')
    const created = await postMutations.create(db, { title: 'To Unpublish' }, null)
    await sqliteOf(db)
      .update(postMetaTable)
      .set({ published: true, publishedRevisionId: 1 })
      .where(eq(postMetaTable.id, Number(created.id)))
    const result = await postMutations.unpublish(db, Number(created.id))
    expect(result.unpublished).toBe(true)
    expect(result.dto.published).toBe(false)
  })
})

describe('content/lifecycle (post adapter) — saveBody draft / publish', () => {
  it('saves a draft revision for an existing post', async () => {
    const { postMutations } = await import('../../../../../src/domains/posts/descriptor')
    const created = await postMutations.create(db, { title: 'Draft Me' }, null)
    const { saveBody } = await import('../../../../../src/domains/content/lifecycle')
    const { postLifecycleAdapter } = await import('../../../../../src/domains/posts/descriptor')
    const r = await saveBody(
      db,
      postLifecycleAdapter,
      {
        entityId: Number(created.id),
        body: lexicalBodyWith([lexicalParagraph('hi')]),
        authorId: null,
        resolveMusicEmbeds: stubMusicResolver(),
      },
      'draft',
    )
    expect(r.status).toBe('saved')
  })
  it('publishes the latest revision', async () => {
    const { postMutations } = await import('../../../../../src/domains/posts/descriptor')
    const created = await postMutations.create(db, { title: 'Publish Me' }, null)
    const { saveBody } = await import('../../../../../src/domains/content/lifecycle')
    const { postLifecycleAdapter } = await import('../../../../../src/domains/posts/descriptor')
    const r = await saveBody(
      db,
      postLifecycleAdapter,
      {
        entityId: Number(created.id),
        body: lexicalBodyWith([lexicalParagraph('pub')]),
        authorId: null,
        resolveMusicEmbeds: stubMusicResolver(),
      },
      'publish',
    )
    expect(r.status).toBe('saved')
  })
  it('audits a force save against the latest revision of any status (not just drafts)', async () => {
    const { postMutations } = await import('../../../../../src/domains/posts/descriptor')
    const created = await postMutations.create(db, { title: 'Force Audit' }, null)
    const pid = Number(created.id)
    await seedContent({
      type: 'post',
      ownerId: pid,
      revisionNo: 1,
      status: 'published',
      clientRevisionToken: '00000000-0000-4000-8000-000000000042',
    })
    const { saveBody } = await import('../../../../../src/domains/content/lifecycle')
    const { postLifecycleAdapter } = await import('../../../../../src/domains/posts/descriptor')
    const spy = vi.spyOn(postLifecycleAdapter, 'recordForceOverwrite')
    try {
      const r = await saveBody(
        db,
        postLifecycleAdapter,
        {
          entityId: pid,
          body: lexicalBodyWith([lexicalParagraph('force')]),
          authorId: null,
          expectedClientRevisionToken: 'stale-token',
          force: true,
          resolveMusicEmbeds: stubMusicResolver(),
        },
        'draft',
      )
      expect(r.status).toBe('saved')
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy.mock.calls[0]?.[0].overwritten.clientRevisionToken).toBe('00000000-0000-4000-8000-000000000042')
    } finally {
      spy.mockRestore()
    }
  })
})

describe('posts/services/search-index — indexPostFromRevision', () => {
  it('inserts a search index row from the revision bodyText', async () => {
    const pid = await seedPost({ slug: 'idx-post' })
    const revId = await seedContent({
      type: 'post',
      ownerId: pid,
      revisionNo: 1,
      status: 'published',
      bodyText: 'body',
    })
    const { indexPostFromRevision } = await import('../../../../../src/domains/posts/services/search-index')
    const { findContentById } = await import('@kobato/db/sqlite/operations/content/entity-revision')
    const revision = findContentById(db, revId)
    expect(revision).not.toBeNull()
    const indexed = await indexPostFromRevision(db, pid, revision!)
    expect(indexed).toBe(true)
    const { postSearchIndex } = await import('@kobato/db/sqlite/schema/content')
    const rows = await sqliteOf(db).select().from(postSearchIndex)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.plainText).toBe('body')
  })
})

describe('posts/services/single — findPostMetaById / BySlug / PublicBySlug', () => {
  it('finds a row by id', async () => {
    const id = await seedPost({ slug: 'find-id' })
    const { findPostMetaById } = await import('../../../../../src/domains/posts/services/single')
    const r = findPostMetaById(db, id)
    expect(r?.slug).toBe('find-id')
  })
  it('finds a row by slug', async () => {
    await seedPost({ slug: 'find-slug' })
    const { findPostMetaBySlug } = await import('../../../../../src/domains/posts/services/single')
    const r = findPostMetaBySlug(db, 'find-slug')
    expect(r).not.toBeNull()
  })
  it('skips soft-deleted rows in the public lookup', async () => {
    await seedPost({ slug: 'pub-deleted', deletedAt: new Date() })
    const { findPublicPostMetaBySlug } = await import('../../../../../src/domains/posts/services/single')
    expect(findPublicPostMetaBySlug(db, 'pub-deleted')).toBeNull()
  })
  it('returns null when the slug does not exist', async () => {
    const { findPublicPostMetaBySlug } = await import('../../../../../src/domains/posts/services/single')
    expect(findPublicPostMetaBySlug(db, 'nope')).toBeNull()
  })
})

describe('posts/services/single — findPostBySlug', () => {
  it('returns null when slug does not exist', async () => {
    const { findPostBySlug } = await import('../../../../../src/domains/posts/services/single')
    expect(await findPostBySlug(db, 'nope')).toBeNull()
  })
  it('returns null for a soft-deleted row', async () => {
    await seedPost({ slug: 'del', deletedAt: new Date() })
    const { findPostBySlug } = await import('../../../../../src/domains/posts/services/single')
    expect(await findPostBySlug(db, 'del')).toBeNull()
  })
  it('returns the post with body when published + revision exists', async () => {
    const revId = await seedContent({ type: 'post', revisionNo: 1, status: 'published' })
    const pid = await seedPost({ slug: 'full', publishedRevisionId: revId })
    const { findPostBySlug } = await import('../../../../../src/domains/posts/services/single')
    const r = await findPostBySlug(db, 'full')
    expect(r?.id).toBe(String(pid))
  })
  it('returns null for a scheduled post (publishedAt in the future)', async () => {
    const revId = await seedContent({ type: 'post', revisionNo: 1, status: 'published' })
    await seedPost({ slug: 'future', publishedRevisionId: revId, publishedAt: new Date('2099-01-01') })
    const { findPostBySlug } = await import('../../../../../src/domains/posts/services/single')
    expect(await findPostBySlug(db, 'future')).toBeNull()
  })
})

describe('posts/services/public-query — listPublicPosts', () => {
  it('applies limit + offset', async () => {
    await seedPost({ slug: 'a', publishedRevisionId: 1, firstPublishedAt: new Date('2026-01-01') })
    await seedPost({ slug: 'b', publishedRevisionId: 1, firstPublishedAt: new Date('2026-02-01') })
    const { listPublicPosts } = await import('../../../../../src/domains/posts/services/public-query')
    const rows = await listPublicPosts(db, { limit: 1 })
    expect(rows).toHaveLength(1)
  })
  it('filters by category', async () => {
    const techId = await seedCategory('tech')
    const lifeId = await seedCategory('life')
    await seedPost({ slug: 'a', publishedRevisionId: 1, categoryId: techId })
    await seedPost({ slug: 'b', publishedRevisionId: 1, categoryId: lifeId })
    const { listPublicPosts } = await import('../../../../../src/domains/posts/services/public-query')
    const rows = await listPublicPosts(db, { categoryId: techId })
    expect(rows).toHaveLength(1)
  })
})

describe('posts/services/public-query — countPublicPosts', () => {
  it('counts rows matching filters', async () => {
    await seedPost({ slug: 'a', publishedRevisionId: 1 })
    await seedPost({ slug: 'b', publishedRevisionId: 1 })
    const { countPublicPosts } = await import('../../../../../src/domains/posts/services/public-query')
    expect(await countPublicPosts(db)).toBe(2)
  })
})

describe('posts/services/public-query — listPublicPostCardsPaginated', () => {
  it('paginates post cards', async () => {
    for (let i = 0; i < 3; i++) {
      await seedPost({ slug: `pg-${i}`, publishedRevisionId: 1 })
    }
    const { listPublicPostCardsPaginated } = await import('../../../../../src/domains/posts/services/public-query')
    const cards = await listPublicPostCardsPaginated(db, 1, 2)
    expect(cards).toHaveLength(2)
  })
})

describe('posts/services/public-query — getClientPostsWithMetadata', () => {
  it('returns [] for empty input', async () => {
    const { getClientPostsWithMetadata } = await import('../../../../../src/domains/posts/services/public-query')
    expect(await getClientPostsWithMetadata(db, [], { likes: true, views: true, comments: true })).toEqual([])
  })
  it('joins likes/views/comments metadata per post', async () => {
    const pid = await seedPost({ slug: 'meta', publishedRevisionId: 1 })
    const { getClientPostsWithMetadata } = await import('../../../../../src/domains/posts/services/public-query')
    const out = await getClientPostsWithMetadata(db, [{ id: String(pid) }], {
      likes: true,
      views: true,
      comments: true,
    })
    expect(out).toHaveLength(1)
    expect(out[0]?.meta).toEqual({ likes: 0, views: 0, comments: 0 })
  })
})

describe('posts/services/featured — selectFeaturePosts', () => {
  it('returns [] when featureEnabled=false', async () => {
    const { selectFeaturePosts } = await import('../../../../../src/domains/posts/services/featured')
    const out = await selectFeaturePosts(db, 'seed')
    expect(out).toEqual([])
  })
  it('returns pinned posts first when featureEnabled=true', async () => {
    const { BLOG_SETTINGS_SNAPSHOT_SLOT } = await import('../../../../../src/floor/settings/snapshot')
    const { TEST_BLOG_SETTINGS_BUNDLE } = await import('@kobato/api/tests/utils/blog-settings')
    const tweaked = {
      ...TEST_BLOG_SETTINGS_BUNDLE,
      content: {
        ...TEST_BLOG_SETTINGS_BUNDLE.content!,
        post: { ...TEST_BLOG_SETTINGS_BUNDLE.content!.post, featureEnabled: true },
      },
    }
    BLOG_SETTINGS_SNAPSHOT_SLOT.write(tweaked)
    try {
      await seedPost({ slug: 'pin1', publishedRevisionId: 1, pinnedAt: new Date('2026-01-01'), cover: '/c.png' })
      await seedPost({ slug: 'pin2', publishedRevisionId: 1, pinnedAt: new Date('2026-01-02'), cover: '/c.png' })
      await seedPost({ slug: 'pin3', publishedRevisionId: 1, pinnedAt: new Date('2026-01-03'), cover: '/c.png' })
      const { selectFeaturePosts } = await import('../../../../../src/domains/posts/services/featured')
      const out = await selectFeaturePosts(db, 'seed')
      expect(out).toHaveLength(3)
    } finally {
      BLOG_SETTINGS_SNAPSHOT_SLOT.write(TEST_BLOG_SETTINGS_BUNDLE)
    }
  })
  it('falls back to recent posts when fewer than 3 are pinned', async () => {
    const { BLOG_SETTINGS_SNAPSHOT_SLOT } = await import('../../../../../src/floor/settings/snapshot')
    const { TEST_BLOG_SETTINGS_BUNDLE } = await import('@kobato/api/tests/utils/blog-settings')
    const tweaked = {
      ...TEST_BLOG_SETTINGS_BUNDLE,
      content: {
        ...TEST_BLOG_SETTINGS_BUNDLE.content!,
        post: { ...TEST_BLOG_SETTINGS_BUNDLE.content!.post, featureEnabled: true },
      },
    }
    BLOG_SETTINGS_SNAPSHOT_SLOT.write(tweaked)
    try {
      await seedPost({ slug: 'pin1', publishedRevisionId: 1, pinnedAt: new Date('2026-01-01'), cover: '/c.png' })
      for (let i = 0; i < 20; i++) {
        await seedPost({
          slug: `cov-${i}`,
          publishedRevisionId: 1,
          cover: '/c.png',
          firstPublishedAt: new Date('2025-01-01'),
        })
      }
      const { selectFeaturePosts } = await import('../../../../../src/domains/posts/services/featured')
      const out = await selectFeaturePosts(db, 'seed')
      expect(out).toHaveLength(3)
      expect(out[0]?.slug).toBe('pin1')
    } finally {
      BLOG_SETTINGS_SNAPSHOT_SLOT.write(TEST_BLOG_SETTINGS_BUNDLE)
    }
  })
  it('never queries post_tag and costs the same for 5 and 15 posts', async () => {
    const { BLOG_SETTINGS_SNAPSHOT_SLOT } = await import('../../../../../src/floor/settings/snapshot')
    const tweaked = {
      ...TEST_BLOG_SETTINGS_BUNDLE,
      content: {
        ...TEST_BLOG_SETTINGS_BUNDLE.content!,
        post: { ...TEST_BLOG_SETTINGS_BUNDLE.content!.post, featureEnabled: true },
      },
    }
    BLOG_SETTINGS_SNAPSHOT_SLOT.write(tweaked)
    try {
      await seedPost({ slug: 'pin1', publishedRevisionId: 1, pinnedAt: new Date('2026-01-01'), cover: '/c.png' })
      await seedPost({ slug: 'pin2', publishedRevisionId: 1, pinnedAt: new Date('2026-01-02'), cover: '/c.png' })
      await seedPost({ slug: 'pin3', publishedRevisionId: 1, pinnedAt: new Date('2026-01-03'), cover: '/c.png' })
      const seedFiller = async (prefix: string, count: number): Promise<void> => {
        for (let i = 0; i < count; i++) {
          await seedPost({ slug: `${prefix}-${i}`, publishedRevisionId: 1, publishedAt: new Date('2025-01-01') })
        }
      }
      await seedFiller('filler-small', 2)
      const small = countingDatabaseOf()
      const { selectFeaturePosts } = await import('../../../../../src/domains/posts/services/featured')
      expect(await selectFeaturePosts(small.db, 'seed')).toHaveLength(3)
      expect(small.queries.some((query) => query.includes('"post_tag"'))).toBe(false)

      await seedFiller('filler-large', 10)
      const large = countingDatabaseOf()
      expect(await selectFeaturePosts(large.db, 'seed')).toHaveLength(3)
      expect(large.queries.some((query) => query.includes('"post_tag"'))).toBe(false)
      expect(large.queries).toHaveLength(small.queries.length)
    } finally {
      BLOG_SETTINGS_SNAPSHOT_SLOT.write(TEST_BLOG_SETTINGS_BUNDLE)
    }
  })
})

describe('posts/services/featured — selectSidebarPosts', () => {
  it('returns [] when the recent-posts widget is disabled or its count is zero', async () => {
    await seedPost({ slug: 'side', publishedRevisionId: 1, publishedAt: new Date('2020-01-01') })
    const { selectSidebarPosts } = await import('../../../../../src/domains/posts/services/featured')
    expect(await selectSidebarPosts(db, sidebarSelection('post:1|2026-11-08|1', 0))).toEqual([])
  })

  it('returns posts when published + revision exists', async () => {
    await seedPost({ slug: 'side', publishedRevisionId: 1, publishedAt: new Date('2020-01-01') })
    const { selectSidebarPosts } = await import('../../../../../src/domains/posts/services/featured')
    const rows = await selectSidebarPosts(db, sidebarSelection())
    expect(rows[0]?.slug).toBe('side')
  })

  it('returns up to count distinct posts from the live set', async () => {
    await seedPost({ slug: 's1', publishedRevisionId: 1, publishedAt: new Date('2020-01-01') })
    await seedPost({ slug: 's2', publishedRevisionId: 2, publishedAt: new Date('2020-01-02') })
    await seedPost({ slug: 's3', publishedRevisionId: 3, publishedAt: new Date('2020-01-03') })
    const { selectSidebarPosts } = await import('../../../../../src/domains/posts/services/featured')

    const two = await selectSidebarPosts(db, sidebarSelection('post:1|2026-11-08|1', 2))
    expect(two).toHaveLength(2)
    expect(new Set(two.map((r) => r.slug)).size).toBe(2)
    for (const row of two) {
      expect(['s1', 's2', 's3']).toContain(row.slug)
    }

    const all = await selectSidebarPosts(db, sidebarSelection('post:1|2026-11-08|1', 10))
    expect(all).toHaveLength(3)
  })

  it('is stable for the same representation (scope + day + revision)', async () => {
    for (let i = 0; i < 8; i++) {
      await seedPost({ slug: `p-${i}`, publishedRevisionId: i + 1, publishedAt: new Date('2020-01-01') })
    }
    const { selectSidebarPosts } = await import('../../../../../src/domains/posts/services/featured')

    const first = await selectSidebarPosts(db, sidebarSelection('post:1|2026-11-08|1', 3))
    const second = await selectSidebarPosts(db, sidebarSelection('post:1|2026-11-08|1', 3))

    expect(second.map((row) => row.slug)).toEqual(first.map((row) => row.slug))
    expect(second).not.toBe(first)
    for (const row of first) {
      expect(row.permalink).toBe(`/posts/${row.slug}`)
    }
    expect(first[0]?.title).toBe('Untitled')
  })

  it('rotates when the calendar day / scope / settings revision changes', async () => {
    for (let i = 0; i < 8; i++) {
      await seedPost({ slug: `p-${i}`, publishedRevisionId: i + 1, publishedAt: new Date('2020-01-01') })
    }
    const { selectSidebarPosts } = await import('../../../../../src/domains/posts/services/featured')

    const selections = new Set<string>()
    for (const seed of [
      'post:1|2026-11-08|1',
      'post:1|2026-11-09|1',
      'post:1|2026-11-10|1',
      'post:1|2026-11-11|1',
      'post:2|2026-11-08|1',
      'post:1|2026-11-08|2',
    ]) {
      const rows = await selectSidebarPosts(db, sidebarSelection(seed, 3))
      selections.add(rows.map((row) => row.slug).join(','))
    }
    expect(selections.size).toBeGreaterThan(1)
  })

  it('re-picks when the candidate set changes (same day/scope/revision)', async () => {
    for (let i = 0; i < 6; i++) {
      await seedPost({ slug: `c-${i}`, publishedRevisionId: i + 1, publishedAt: new Date('2020-01-01') })
    }
    const { selectSidebarPosts } = await import('../../../../../src/domains/posts/services/featured')
    const before = await selectSidebarPosts(db, sidebarSelection('post:1|2026-11-08|1', 3))

    await seedPost({ slug: 'c-new', publishedRevisionId: 7, publishedAt: new Date('2020-01-01') })
    const after = await selectSidebarPosts(db, sidebarSelection('post:1|2026-11-08|1', 3))

    expect(after.map((row) => row.slug).join(',')).not.toBe(before.map((row) => row.slug).join(','))
  })

  it('reads the post table a constant number of times regardless of count', async () => {
    for (let i = 0; i < 10; i++) {
      await seedPost({ slug: `q-${i}`, publishedRevisionId: i + 1, publishedAt: new Date('2020-01-01') })
    }
    const { db: counting, queries } = countingDatabaseOf()
    const { selectSidebarPosts } = await import('../../../../../src/domains/posts/services/featured')

    const rows = await selectSidebarPosts(counting, sidebarSelection('post:1|2026-11-08|1', 5))

    expect(rows).toHaveLength(5)
    expect(new Set(rows.map((r) => r.slug)).size).toBe(5)
    const postTableQueries = queries.filter((q) => q.includes('"post"'))
    expect(postTableQueries).toHaveLength(2)
    expect(queries).toHaveLength(2)
  })
})

describe('posts/services/public-query — listSitemapPosts', () => {
  it('returns rows with slug + dates for published posts', async () => {
    await seedPost({ slug: 'sm', publishedRevisionId: 1 })
    const { listSitemapPosts } = await import('../../../../../src/domains/posts/services/public-query')
    const rows = await listSitemapPosts(db)
    expect(rows[0]?.slug).toBe('sm')
  })
})

describe('posts/services/public-query — listPostCardsBySlugs', () => {
  it('returns [] for empty slugs', async () => {
    const { listPostCardsBySlugs } = await import('../../../../../src/domains/posts/services/public-query')
    expect(await listPostCardsBySlugs(db, [])).toEqual([])
  })
  it('returns cards by slug', async () => {
    await seedPost({ slug: 'slug-a', publishedRevisionId: 1, published: true })
    const { listPostCardsBySlugs } = await import('../../../../../src/domains/posts/services/public-query')
    const cards = await listPostCardsBySlugs(db, ['slug-a'])
    expect(cards).toHaveLength(1)
    expect(cards[0]?.slug).toBe('slug-a')
  })
  it('returns cards in the caller slug order, not date order', async () => {
    const now = new Date()
    await seedPost({ slug: 'alpha-match', title: 'alpha match', publishedRevisionId: 1, publishedAt: now })
    await seedPost({
      slug: 'match-beta',
      title: 'match beta',
      publishedRevisionId: 1,
      publishedAt: new Date(now.getTime() - 1000),
    })
    await seedPost({
      slug: 'match-gamma',
      title: 'match gamma',
      publishedRevisionId: 1,
      publishedAt: new Date(now.getTime() - 2000),
    })
    const { listPostCardsBySlugs } = await import('../../../../../src/domains/posts/services/public-query')
    const { searchPostOptions } = await import('../../../../../src/domains/posts/services/search-query')
    const cards = await listPostCardsBySlugs(db, ['match-gamma', 'alpha-match', 'match-beta'], searchPostOptions())
    expect(cards.map((card) => card.slug)).toEqual(['match-gamma', 'alpha-match', 'match-beta'])
  })
  it('excludes published rows that never had a revision promoted', async () => {
    await seedPost({ slug: 'never-promoted', title: 'Never Promoted', published: true, publishedRevisionId: null })
    await seedPost({ slug: 'promoted-live', title: 'Promoted Live', publishedRevisionId: 1 })
    const { listPostCardsBySlugs } = await import('../../../../../src/domains/posts/services/public-query')
    const { searchPostOptions } = await import('../../../../../src/domains/posts/services/search-query')
    const cards = await listPostCardsBySlugs(db, ['never-promoted', 'promoted-live'], searchPostOptions())
    expect(cards.map((card) => card.slug)).toEqual(['promoted-live'])
  })
  it('keeps hidden hits under the search options and drops them under the default gate', async () => {
    await seedPost({ slug: 'hidden-hit', publishedRevisionId: 1, visible: false })
    const { listPostCardsBySlugs } = await import('../../../../../src/domains/posts/services/public-query')
    const { searchPostOptions } = await import('../../../../../src/domains/posts/services/search-query')
    expect(await listPostCardsBySlugs(db, ['hidden-hit'], searchPostOptions())).toHaveLength(1)
    expect(await listPostCardsBySlugs(db, ['hidden-hit'])).toEqual([])
  })
})

describe('posts/services/taxonomy — listPostTitlesByCategoryId / listPostTitlesByTaxonomy', () => {
  it('returns only titles, including hidden and scheduled posts', async () => {
    const techId = await seedCategory('tech')
    const lifeId = await seedCategory('life')
    await seedPost({ slug: 'vis', title: 'Visible', publishedRevisionId: 1, categoryId: techId })
    await seedPost({ slug: 'hid', title: 'Hidden', publishedRevisionId: 1, categoryId: techId, visible: false })
    await seedPost({
      slug: 'sch',
      title: 'Scheduled',
      publishedRevisionId: 1,
      categoryId: techId,
      publishedAt: new Date('2099-01-01'),
    })
    await seedPost({ slug: 'other', title: 'Other', publishedRevisionId: 1, categoryId: lifeId })
    const { listPostTitlesByCategoryId } = await import('../../../../../src/domains/posts/services/taxonomy')
    const titles = await listPostTitlesByCategoryId(db, techId)
    expect(titles.sort()).toEqual(['Hidden', 'Scheduled', 'Visible'])
  })
  it('excludes drafts (no published revision) and matches tags by name', async () => {
    const tid = await seedTag('React')
    const livePid = await seedPost({ slug: 'live', title: 'Live', publishedRevisionId: 1 })
    const draftPid = await seedPost({ slug: 'draft', title: 'Draft', published: false, publishedRevisionId: null })
    await linkTag(livePid, tid)
    await linkTag(draftPid, tid)
    const { listPostTitlesByTaxonomy } = await import('../../../../../src/domains/posts/services/taxonomy')
    expect(await listPostTitlesByTaxonomy(db, 'React')).toEqual(['Live'])
  })
})

describe('posts/services/feed — listPublicPostsWithContent', () => {
  it('returns posts with the hydrated published revision', async () => {
    const revId = await seedContent({ type: 'post', revisionNo: 1, status: 'published' })
    await seedPost({ slug: 'feed', publishedRevisionId: revId })
    const { listPublicPostsWithContent } = await import('../../../../../src/domains/posts/services/feed')
    const posts = await listPublicPostsWithContent(db)
    expect(posts[0]?.slug).toBe('feed')
  })
})

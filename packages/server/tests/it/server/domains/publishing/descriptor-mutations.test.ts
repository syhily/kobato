import { findTagNamesByPostId } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { slugRegistry } from '@kobato/db/sqlite/schema/config'
import { content as contentTable, postSearchIndex } from '@kobato/db/sqlite/schema/content'
import { page as pageTable } from '@kobato/db/sqlite/schema/page'
import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { isLive } from '@kobato/server/domains/publishing/live-gate'
import {
  deleteEntityMeta,
  restoreEntityMeta,
  saveEntityMeta,
  unpublishEntityMeta,
} from '@kobato/server/domains/publishing/mutations'
import { toAdminPostDto } from '@kobato/server/domains/publishing/projection'
import { get as cacheGet, set as cacheSet } from '@kobato/server/infra/cache/registry'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { lexicalBodyWith, lexicalParagraph } from '@kobato/server/tests/utils/lexical'
import { adminActor } from '@kobato/server/tests/utils/session'
import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import z from 'zod'
import '@kobato/server/render/warmup/content-cache'

const ADMIN_ACTOR = adminActor()
const zodString = z.string().trim()
const sitemapParams = { settingsRevision: 'descriptor-mutations-probe' }

async function seedSitemapSentinel(): Promise<void> {
  await cacheSet('sitemap', sitemapParams, 'sentinel-sitemap')
}

async function sitemapSentinelPresent(): Promise<boolean> {
  return (await cacheGet('sitemap', sitemapParams, zodString)) !== null
}

function breakSearchIndexDeletes(): void {
  db.run(
    'CREATE TRIGGER IF NOT EXISTS test_block_search_index_delete BEFORE DELETE ON post_search_index BEGIN SELECT RAISE(ABORT, "index down"); END',
  )
}

function restoreSearchIndexTriggers(): void {
  db.run('DROP TRIGGER IF EXISTS test_block_search_index_delete')
  db.run('DROP TRIGGER IF EXISTS test_fail_index_insert')
}

const db = getTestDb()

beforeEach(async () => {
  restoreSearchIndexTriggers()
  await clearAllTables(db)
  await seedSitemapSentinel()
})

afterAll(() => {
  restoreSearchIndexTriggers()
})

const VALID_BODY = lexicalBodyWith([lexicalParagraph('hi')])

async function seedPublishedPost(slug: string): Promise<{ postId: number; revisionId: number }> {
  const contentRows = await db
    .insert(contentTable)
    .values({ type: 'post', ownerId: 0, revisionNo: 1, status: 'published', body: VALID_BODY, bodyText: 'hi' })
    .returning({ id: contentTable.id })
  const revisionId = contentRows[0].id
  const postRows = await db
    .insert(postMetaTable)
    .values({
      slug,
      title: `Post ${slug}`,
      published: true,
      publishedRevisionId: revisionId,
      publishedAt: new Date('2026-01-01'),
      firstPublishedAt: new Date('2026-01-01'),
    })
    .returning({ id: postMetaTable.id })
  const postId = postRows[0].id
  await db.update(contentTable).set({ ownerId: postId }).where(eq(contentTable.id, revisionId))
  await db.insert(slugRegistry).values({ slug, entityType: 'post', entityId: postId })
  return { postId, revisionId }
}

async function seedIndexRow(postId: number, plainText = 'hi'): Promise<void> {
  await db.insert(postSearchIndex).values({ postId, plainText, updatedAt: new Date() })
}

async function indexRows(): Promise<(typeof postSearchIndex.$inferSelect)[]> {
  return db.select().from(postSearchIndex)
}

describe('posts/descriptor — createPostMeta', () => {
  it('creates a post with tags and a slug-registry row', async () => {
    const dto = await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { slug: 'hello', title: 'Hello', tags: ['tag1'] },
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
      authorId: 1,
    })

    expect(dto.slug).toBe('hello')
    expect(dto.tags).toEqual(['tag1'])

    const meta = await db.select().from(postMetaTable).where(eq(postMetaTable.slug, 'hello'))
    expect(meta).toHaveLength(1)
    expect(meta[0]?.authorId).toBe(1)
    const registry = await db.select().from(slugRegistry).where(eq(slugRegistry.slug, 'hello'))
    expect(registry[0]?.entityType).toBe('post')
    expect(registry[0]?.entityId).toBe(meta[0].id)
  })

  it('creates a post on behalf of a non-admin viewer', async () => {
    const dto = await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { slug: 'hello', title: 'Hello' },
      actor: { id: 2, role: 'author' },
      settings: getBlogSettingsBundleSync(),
    })

    const meta = await db.select().from(postMetaTable).where(eq(postMetaTable.slug, 'hello'))
    expect(meta[0]?.authorId).toBe(2)
    expect(dto.id).toBe(String(meta[0].id))
  })

  it('throws CONFLICT when another post already owns the slug', async () => {
    await seedPublishedPost('hello')

    await expect(
      saveEntityMeta({
        kind: 'post',
        db: db,
        input: { slug: 'hello', title: 'Hello' },
        actor: ADMIN_ACTOR,
        settings: getBlogSettingsBundleSync(),
        authorId: 1,
      }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
    })
    await expect(
      saveEntityMeta({
        kind: 'post',
        db: db,
        input: { slug: 'hello', title: 'Hello' },
        actor: ADMIN_ACTOR,
        settings: getBlogSettingsBundleSync(),
        authorId: 1,
      }),
    ).rejects.toMatchObject({
      descriptor: { messageKey: 'content.error.slugTakenByEntity', params: { slug: 'hello', entity: 'post' } },
    })
  })

  it('throws CONFLICT when a page already holds the slug in the registry', async () => {
    const pageRows = await db.insert(pageTable).values({ slug: 'cross', title: 'Page cross' }).returning()
    await db.insert(slugRegistry).values({ slug: 'cross', entityType: 'page', entityId: pageRows[0].id })

    await expect(
      saveEntityMeta({
        kind: 'post',
        db: db,
        input: { slug: 'cross', title: 'Cross' },
        actor: ADMIN_ACTOR,
        settings: getBlogSettingsBundleSync(),
        authorId: 1,
      }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
    })
    await expect(
      saveEntityMeta({
        kind: 'post',
        db: db,
        input: { slug: 'cross', title: 'Cross' },
        actor: ADMIN_ACTOR,
        settings: getBlogSettingsBundleSync(),
        authorId: 1,
      }),
    ).rejects.toMatchObject({
      descriptor: { messageKey: 'content.error.slugTakenByEntity', params: { slug: 'cross', entity: 'page' } },
    })
  })

  it('throws CONFLICT when a stale registry row owns the slug (the registry constraint leg)', async () => {
    await db.insert(slugRegistry).values({ slug: 'stale', entityType: 'post', entityId: 999 })

    await expect(
      saveEntityMeta({
        kind: 'post',
        db: db,
        input: { slug: 'stale', title: 'Stale' },
        actor: ADMIN_ACTOR,
        settings: getBlogSettingsBundleSync(),
        authorId: 1,
      }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
    })
    await expect(
      saveEntityMeta({
        kind: 'post',
        db: db,
        input: { slug: 'stale', title: 'Stale' },
        actor: ADMIN_ACTOR,
        settings: getBlogSettingsBundleSync(),
        authorId: 1,
      }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      descriptor: { messageKey: 'content.error.slugConflict', params: { slug: 'stale' } },
    })
  })
})

describe('posts/descriptor — updatePostMeta', () => {
  it('updates slug/title/tags and moves the registry row', async () => {
    const { postId } = await seedPublishedPost('old')

    const dto = await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { id: postId, slug: 'new', title: 'New', tags: ['tag1'] },
      id: { id: postId, slug: 'new', title: 'New', tags: ['tag1'] }.id,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    expect(dto.slug).toBe('new')
    expect(dto.title).toBe('New')
    expect(dto.tags).toEqual(['tag1'])
    const registry = await db.select().from(slugRegistry).where(eq(slugRegistry.entityId, postId))
    expect(registry[0]?.slug).toBe('new')
  })

  it('keeps the original pinnedAt when an already-pinned post is re-saved with a fresh stamp', async () => {
    const { postId } = await seedPublishedPost('pinned')
    const original = new Date('2026-01-15T08:00:00.000Z')
    await db.update(postMetaTable).set({ pinnedAt: original }).where(eq(postMetaTable.id, postId))

    await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { id: postId, slug: 'pinned', title: 'Post pinned', pinnedAt: new Date() },
      id: { id: postId, slug: 'pinned', title: 'Post pinned', pinnedAt: new Date() }.id,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    const meta = await db.select().from(postMetaTable).where(eq(postMetaTable.id, postId))
    expect(meta[0]?.pinnedAt?.getTime()).toBe(original.getTime())
  })

  it('applies the incoming stamp when pinning a previously unpinned post', async () => {
    const { postId } = await seedPublishedPost('pin-me')
    const stamp = new Date('2026-02-01T12:00:00.000Z')

    await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { id: postId, slug: 'pin-me', title: 'Post pin-me', pinnedAt: stamp },
      id: { id: postId, slug: 'pin-me', title: 'Post pin-me', pinnedAt: stamp }.id,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    const meta = await db.select().from(postMetaTable).where(eq(postMetaTable.id, postId))
    expect(meta[0]?.pinnedAt?.getTime()).toBe(stamp.getTime())
  })

  it('clears pinnedAt on unpin and leaves it untouched when omitted', async () => {
    const { postId } = await seedPublishedPost('pin-cycle')
    const original = new Date('2026-01-15T08:00:00.000Z')
    await db.update(postMetaTable).set({ pinnedAt: original }).where(eq(postMetaTable.id, postId))

    await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { id: postId, slug: 'pin-cycle', title: 'Post pin-cycle' },
      id: { id: postId, slug: 'pin-cycle', title: 'Post pin-cycle' }.id,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    let meta = await db.select().from(postMetaTable).where(eq(postMetaTable.id, postId))
    expect(meta[0]?.pinnedAt?.getTime()).toBe(original.getTime())

    await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { id: postId, slug: 'pin-cycle', title: 'Post pin-cycle', pinnedAt: null },
      id: { id: postId, slug: 'pin-cycle', title: 'Post pin-cycle', pinnedAt: null }.id,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    meta = await db.select().from(postMetaTable).where(eq(postMetaTable.id, postId))
    expect(meta[0]?.pinnedAt).toBeNull()
  })

  it('invalidates and re-indexes when a PUBLISHED post meta is updated', async () => {
    const { postId } = await seedPublishedPost('old')

    await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { id: postId, slug: 'old', title: 'Renamed', tags: [] },
      id: { id: postId, slug: 'old', title: 'Renamed', tags: [] }.id,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    const rows = await indexRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.postId).toBe(postId)
    expect(rows[0]?.plainText).toBe('hi')
    expect(await sitemapSentinelPresent()).toBe(false)
  })

  it('does not invalidate or index when an unpublished post meta is updated', async () => {
    const created = await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { slug: 'draft', title: 'Draft' },
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
      authorId: 1,
    })
    await seedSitemapSentinel()
    await db.delete(postSearchIndex).where(eq(postSearchIndex.postId, Number(created.id)))

    await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { id: Number(created.id), slug: 'draft', title: 'Draft v2' },
      id: { id: Number(created.id), slug: 'draft', title: 'Draft v2' }.id,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    expect(await sitemapSentinelPresent()).toBe(true)
    expect(await indexRows()).toHaveLength(0)
  })

  it('publishedAt: null cancels a pending schedule — stays unpublished, drops the future timestamp', async () => {
    const { postId } = await seedPublishedPost('scheduled')
    const future = new Date(Date.now() + 86_400_000)
    await db.update(postMetaTable).set({ publishedAt: future }).where(eq(postMetaTable.id, postId))

    const dto = await saveEntityMeta({
      kind: 'post',
      db: db,
      input: {
        id: postId,
        slug: 'scheduled',
        title: 'Post scheduled',
        publishedAt: null,
      },
      id: {
        id: postId,
        slug: 'scheduled',
        title: 'Post scheduled',
        publishedAt: null,
      }.id,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    expect(dto.published).toBe(false)
    const meta = await db.select().from(postMetaTable).where(eq(postMetaTable.id, postId))
    expect(meta[0]?.published).toBe(false)
    expect(meta[0]?.publishedAt.getTime()).toBeLessThanOrEqual(Date.now())
    expect(
      isLive({
        deletedAt: meta[0].deletedAt,
        published: meta[0].published,
        publishedRevisionId: meta[0].publishedRevisionId,
        publishedAt: meta[0].publishedAt,
      }),
    ).toBe(false)
  })

  it('omitting publishedAt leaves an existing schedule untouched', async () => {
    const { postId } = await seedPublishedPost('scheduled')
    const future = new Date(Date.now() + 86_400_000)
    await db.update(postMetaTable).set({ publishedAt: future }).where(eq(postMetaTable.id, postId))

    await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { id: postId, slug: 'scheduled', title: 'Post scheduled' },
      id: { id: postId, slug: 'scheduled', title: 'Post scheduled' }.id,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    const meta = await db.select().from(postMetaTable).where(eq(postMetaTable.id, postId))
    expect(meta[0]?.published).toBe(true)
    expect(meta[0]?.publishedAt.getTime()).toBe(future.getTime())
  })
})

describe('posts/descriptor — deletePostMeta', () => {
  it('soft-deletes the meta and removes the registry + index rows', async () => {
    const { postId } = await seedPublishedPost('hello')
    await seedIndexRow(postId)
    expect(await indexRows()).toHaveLength(1)

    const result = await deleteEntityMeta({
      kind: 'post',
      id: postId,
      db: db,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    expect(result.deleted).toBe(true)
    const meta = await db.select().from(postMetaTable).where(eq(postMetaTable.id, postId))
    expect(meta[0]?.deletedAt).not.toBeNull()
    expect(await db.select().from(slugRegistry).where(eq(slugRegistry.slug, 'hello'))).toHaveLength(0)
    expect(await indexRows()).toHaveLength(0)
  })
})

describe('posts/descriptor — unpublishPostMeta', () => {
  it('flips published, reports unpublished, and removes the index row', async () => {
    const { postId } = await seedPublishedPost('hello')
    await seedIndexRow(postId)

    const result = await unpublishEntityMeta({
      kind: 'post',
      id: postId,
      db: db,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    expect(result.unpublished).toBe(true)
    expect(result.dto.published).toBe(false)
    expect(await indexRows()).toHaveLength(0)
  })

  it('is a no-op on an already-draft post: no write, no invalidation, same draft DTO', async () => {
    const created = await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { slug: 'draft', title: 'Draft' },
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
      authorId: 1,
    })
    const postId = Number(created.id)
    const stamp = new Date('2026-01-15T08:00:00.000Z')
    await db.update(postMetaTable).set({ updatedAt: stamp }).where(eq(postMetaTable.id, postId))
    await seedSitemapSentinel()

    const result = await unpublishEntityMeta({
      kind: 'post',
      id: postId,
      db: db,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    expect(result.unpublished).toBe(false)
    const meta = await db.select().from(postMetaTable).where(eq(postMetaTable.id, postId))
    expect(meta[0]?.published).toBe(false)
    expect(meta[0]?.updatedAt.getTime()).toBe(stamp.getTime())
    expect(await sitemapSentinelPresent()).toBe(true)
    expect(await indexRows()).toHaveLength(0)
    expect(result.dto).toEqual(
      toAdminPostDto(meta[0], {
        tags: await findTagNamesByPostId(db, meta[0].id),
        categoryName: result.dto.category,
      }),
    )
  })

  it('swallows an index-removal failure', async () => {
    const { postId } = await seedPublishedPost('hello')
    await seedIndexRow(postId)
    breakSearchIndexDeletes()
    try {
      const result = await unpublishEntityMeta({
        kind: 'post',
        id: postId,
        db: db,
        actor: ADMIN_ACTOR,
        settings: getBlogSettingsBundleSync(),
      })

      expect(result.unpublished).toBe(true)
      expect(result.dto.published).toBe(false)
    } finally {
      restoreSearchIndexTriggers()
    }
  })
})

describe('posts/descriptor — restorePostMeta', () => {
  it('restores a deleted post, reclaims the slug and re-indexes', async () => {
    const { postId } = await seedPublishedPost('hello')
    await deleteEntityMeta({
      kind: 'post',
      id: postId,
      db: db,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    const result = await restoreEntityMeta({
      kind: 'post',
      id: postId,
      db: db,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    expect(result).toEqual({ restored: true, warning: undefined })
    const meta = await db.select().from(postMetaTable).where(eq(postMetaTable.id, postId))
    expect(meta[0]?.deletedAt).toBeNull()
    const registry = await db.select().from(slugRegistry).where(eq(slugRegistry.slug, 'hello'))
    expect(registry[0]?.entityId).toBe(postId)
    const rows = await indexRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.plainText).toBe('hi')
  })

  it('returns the exact index-failure warning when re-indexing fails', async () => {
    const { postId } = await seedPublishedPost('hello')
    await deleteEntityMeta({
      kind: 'post',
      id: postId,
      db: db,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    db.run(
      `CREATE TRIGGER test_fail_index_insert BEFORE INSERT ON post_search_index BEGIN SELECT RAISE(ABORT, 'embedding down'); END`,
    )
    let result
    try {
      result = await restoreEntityMeta({
        kind: 'post',
        id: postId,
        db: db,
        actor: ADMIN_ACTOR,
        settings: getBlogSettingsBundleSync(),
      })
    } finally {
      db.run('DROP TRIGGER IF EXISTS test_fail_index_insert')
    }

    expect(result.restored).toBe(true)
    expect(result.warningDescriptors).toEqual([
      {
        messageKey: 'content.warning.searchIndexFailed',
      },
    ])
  })

  it('returns the index-failure warning when the published revision body is not a Lexical state', async () => {
    const { postId, revisionId } = await seedPublishedPost('legacy')
    await deleteEntityMeta({
      kind: 'post',
      id: postId,
      db: db,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    await db
      .update(contentTable)
      .set({
        body: [{ _type: 'block', _key: 'b1', style: 'normal', children: [{ _type: 'span', _key: 's1', text: 'hi' }] }],
        bodyText: null,
      })
      .where(eq(contentTable.id, revisionId))

    const result = await restoreEntityMeta({
      kind: 'post',
      id: postId,
      db: db,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    expect(result.restored).toBe(true)
    expect(result.warningDescriptors).toEqual([
      {
        messageKey: 'content.warning.searchIndexFailed',
      },
    ])
    expect(await indexRows()).toHaveLength(0)
  })

  it('warns when the restored slug is now owned by a page', async () => {
    const { postId } = await seedPublishedPost('hello')
    await deleteEntityMeta({
      kind: 'post',
      id: postId,
      db: db,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    const pageRows = await db.insert(pageTable).values({ slug: 'hello', title: 'Page hello' }).returning()
    await db.insert(slugRegistry).values({ slug: 'hello', entityType: 'page', entityId: pageRows[0].id })

    const result = await restoreEntityMeta({
      kind: 'post',
      id: postId,
      db: db,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    expect(result.restored).toBe(true)
    expect(result.warningDescriptors?.[0]).toMatchObject({
      messageKey: 'content.warning.slugTakenOnRestore',
      params: { slug: 'hello', occupant: 'page', target: 'post' },
    })
    const registry = await db.select().from(slugRegistry).where(eq(slugRegistry.slug, 'hello'))
    expect(registry[0]?.entityType).toBe('page')
  })

  it('prepends the slug warning ahead of the index warning', async () => {
    const { postId } = await seedPublishedPost('hello')
    await deleteEntityMeta({
      kind: 'post',
      id: postId,
      db: db,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    const pageRows = await db.insert(pageTable).values({ slug: 'hello', title: 'Page hello' }).returning()
    await db.insert(slugRegistry).values({ slug: 'hello', entityType: 'page', entityId: pageRows[0].id })
    db.run(
      `CREATE TRIGGER test_fail_index_insert BEFORE INSERT ON post_search_index BEGIN SELECT RAISE(ABORT, 'embedding down'); END`,
    )
    let result
    try {
      result = await restoreEntityMeta({
        kind: 'post',
        id: postId,
        db: db,
        actor: ADMIN_ACTOR,
        settings: getBlogSettingsBundleSync(),
      })
    } finally {
      db.run('DROP TRIGGER IF EXISTS test_fail_index_insert')
    }

    expect(result.warningDescriptors?.map((d) => d.messageKey)).toEqual([
      'content.warning.slugTakenOnRestore',
      'content.warning.searchIndexFailed',
    ])
  })
})

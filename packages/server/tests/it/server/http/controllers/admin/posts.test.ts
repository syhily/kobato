import { sqliteOf } from '@kobato/db/sqlite/database'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { post as postTable } from '@kobato/db/sqlite/schema/post'
import { user } from '@kobato/db/sqlite/schema/user'
import { call } from '@orpc/server'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { flushAuditLog } from '../../../../../../src/domains/audit/services/batcher'
import { adminPostsRouter } from '../../../../../../src/http/controllers/admin/posts.controller'
import { initAllBatchers, resetAllBatchers } from '../../../../../../src/infra/db/batcher-registry'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '../../../../../utils/integration-db'
import { emptyLexicalBody } from '../../../../../utils/lexical'
import { makeAuthedCtx } from '../../../../../utils/mock-ctx'

const db = getTestDb()

let seq = 0

beforeEach(async () => {
  await clearAllTables(db)
  initAllBatchers(getTestDatabaseHandle())
  vi.clearAllMocks()
})

afterEach(async () => {
  await flushAuditLog()
  await resetAllBatchers()
})

async function seedAdmin(): Promise<number> {
  const [row] = await sqliteOf(db)
    .insert(user)
    .values({ name: 'Admin', email: `admin-${++seq}@example.com`, password: 'hashed', role: 'admin' })
    .returning({ id: user.id })
  return row.id
}

async function seedAuthor(): Promise<number> {
  const [row] = await sqliteOf(db)
    .insert(user)
    .values({ name: 'Author', email: `author-${++seq}@example.com`, password: 'hashed', role: 'author' })
    .returning({ id: user.id })
  return row.id
}

async function seedPost(overrides: Partial<typeof postTable.$inferInsert> = {}) {
  const [row] = await sqliteOf(db)
    .insert(postTable)
    .values({
      slug: `post-${++seq}`,
      title: 'Seeded Post',
      published: true,
      publishedAt: new Date('2026-01-01'),
      ...overrides,
    })
    .returning()
  return row
}

async function seedPublishedRevision(postId: number): Promise<number> {
  const [rev] = await sqliteOf(db)
    .insert(contentTable)
    .values({ type: 'post', ownerId: postId, revisionNo: 1, status: 'published', body: emptyLexicalBody() })
    .returning({ id: contentTable.id })
  await sqliteOf(db).update(postTable).set({ publishedRevisionId: rev.id }).where(eq(postTable.id, postId))
  return rev.id
}

async function seedRevision(postId: number, revisionNo: number, status: 'draft' | 'published' = 'published') {
  const [rev] = await sqliteOf(db)
    .insert(contentTable)
    .values({ type: 'post', ownerId: postId, revisionNo, status, body: emptyLexicalBody() })
    .returning({ id: contentTable.id })
  return rev.id
}

function adminCtx(userId: number) {
  return makeAuthedCtx({ userId: String(userId), role: 'admin', db })
}

function authorCtx(userId: number) {
  return makeAuthedCtx({ userId: String(userId), role: 'author', db })
}

async function auditRowsFor(action: string) {
  await flushAuditLog()
  return sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, action))
}

describe('adminPostsRouter.get', () => {
  it('surfaces NOT_FOUND for a real missing id', async () => {
    await expect(call(adminPostsRouter.get, { id: '999' }, { context: makeAuthedCtx({ db }) })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })

  it('returns the detail dto for the seeded post + published revision', async () => {
    const seeded = await seedPost({ slug: 'hello-world', title: 'Hello World' })
    const revisionId = await seedPublishedRevision(seeded.id)

    const res = await call(adminPostsRouter.get, { id: String(seeded.id) }, { context: makeAuthedCtx({ db }) })

    expect(res.post).toMatchObject({
      id: String(seeded.id),
      slug: 'hello-world',
      title: 'Hello World',
      publishedRevisionId: String(revisionId),
    })
    expect(res.publishedRevision?.id).toBe(String(revisionId))
    expect(res.latestRevision?.id).toBe(String(revisionId))
  })
})

describe('adminPostsRouter.delete', () => {
  it('throws NOT_FOUND when deletePost yields { deleted: false } (real missing id)', async () => {
    const admin = await seedAdmin()
    await expect(call(adminPostsRouter.delete, { id: '999' }, { context: adminCtx(admin) })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })

  it('soft-deletes the row, resolves to undefined (z.void output), and audits post_deleted', async () => {
    const admin = await seedAdmin()
    const seeded = await seedPost()

    const res = await call(adminPostsRouter.delete, { id: String(seeded.id) }, { context: adminCtx(admin) })

    expect(res).toBeUndefined()
    const [row] = await sqliteOf(db).select().from(postTable).where(eq(postTable.id, seeded.id))
    expect(row).toBeDefined()
    expect(row!.deletedAt).not.toBeNull()

    await flushAuditLog()
    const rows = await sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, 'post_deleted'))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      resourceType: 'post',
      resourceId: String(seeded.id),
      actorId: admin,
      actorRole: 'admin',
    })
  })
})

describe('adminPostsRouter.restore', () => {
  it('restores a soft-deleted post and records a post_restored audit row', async () => {
    const admin = await seedAdmin()
    const seeded = await seedPost({ deletedAt: new Date() })

    const res = await call(adminPostsRouter.restore, { id: String(seeded.id) }, { context: adminCtx(admin) })

    expect(res).toEqual({ success: true })
    const [row] = await sqliteOf(db).select().from(postTable).where(eq(postTable.id, seeded.id))
    expect(row!.deletedAt).toBeNull()

    const audits = await auditRowsFor('post_restored')
    expect(audits).toHaveLength(1)
    expect(audits[0]).toMatchObject({
      resourceType: 'post',
      resourceId: String(seeded.id),
      actorId: admin,
    })
  })

  it('throws NOT_FOUND for a missing post', async () => {
    const admin = await seedAdmin()
    await expect(call(adminPostsRouter.restore, { id: '999' }, { context: adminCtx(admin) })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })

  it('lets the owning author restore their own post', async () => {
    const author = await seedAuthor()
    const seeded = await seedPost({ authorId: author, deletedAt: new Date() })

    const res = await call(adminPostsRouter.restore, { id: String(seeded.id) }, { context: authorCtx(author) })

    expect(res).toEqual({ success: true })
    const [row] = await sqliteOf(db).select().from(postTable).where(eq(postTable.id, seeded.id))
    expect(row!.deletedAt).toBeNull()

    const audits = await auditRowsFor('post_restored')
    expect(audits).toHaveLength(1)
    expect(audits[0]).toMatchObject({
      resourceType: 'post',
      resourceId: String(seeded.id),
      actorId: author,
      actorRole: 'author',
    })
  })

  it('answers NOT_FOUND when another author restores the post, leaving it deleted and unaudited', async () => {
    const author = await seedAuthor()
    const other = await seedAuthor()
    const seeded = await seedPost({ authorId: author, deletedAt: new Date() })

    await expect(
      call(adminPostsRouter.restore, { id: String(seeded.id) }, { context: authorCtx(other) }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    const [row] = await sqliteOf(db).select().from(postTable).where(eq(postTable.id, seeded.id))
    expect(row!.deletedAt).not.toBeNull()
    expect(await auditRowsFor('post_restored')).toHaveLength(0)
  })
})

describe('adminPostsRouter.unpublish', () => {
  it('flips the published flag and records a post_unpublished audit row', async () => {
    const admin = await seedAdmin()
    const seeded = await seedPost({ published: true })

    const res = await call(adminPostsRouter.unpublish, { id: String(seeded.id) }, { context: adminCtx(admin) })

    expect(res.post.id).toBe(String(seeded.id))
    expect(res.post.published).toBe(false)
    const [row] = await sqliteOf(db).select().from(postTable).where(eq(postTable.id, seeded.id))
    expect(row!.published).toBe(false)

    const audits = await auditRowsFor('post_unpublished')
    expect(audits).toHaveLength(1)
    expect(audits[0]).toMatchObject({
      resourceType: 'post',
      resourceId: String(seeded.id),
      actorId: admin,
    })
  })

  it('lets the owning author unpublish their own post', async () => {
    const author = await seedAuthor()
    const seeded = await seedPost({ authorId: author, published: true })

    const res = await call(adminPostsRouter.unpublish, { id: String(seeded.id) }, { context: authorCtx(author) })

    expect(res.post.published).toBe(false)
    const audits = await auditRowsFor('post_unpublished')
    expect(audits).toHaveLength(1)
    expect(audits[0]).toMatchObject({ resourceType: 'post', resourceId: String(seeded.id), actorId: author })
  })

  it('answers NOT_FOUND when another author unpublishes the post, leaving it published and unaudited', async () => {
    const author = await seedAuthor()
    const other = await seedAuthor()
    const seeded = await seedPost({ authorId: author, published: true })

    await expect(
      call(adminPostsRouter.unpublish, { id: String(seeded.id) }, { context: authorCtx(other) }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    const [row] = await sqliteOf(db).select().from(postTable).where(eq(postTable.id, seeded.id))
    expect(row!.published).toBe(true)
    expect(await auditRowsFor('post_unpublished')).toHaveLength(0)
  })
})

describe('adminPostsRouter.listRevisions', () => {
  it('returns the real revision rows for the post', async () => {
    const seeded = await seedPost()
    const rev1 = await seedRevision(seeded.id, 1)
    const rev2 = await seedRevision(seeded.id, 2, 'draft')

    const res = await call(
      adminPostsRouter.listRevisions,
      { id: String(seeded.id) },
      { context: makeAuthedCtx({ db }) },
    )

    expect(res.revisions).toHaveLength(2)
    expect(res.revisions.map((revision) => revision.id).sort()).toEqual([String(rev1), String(rev2)].sort())
  })

  it('lets the owning author list their own revisions', async () => {
    const author = await seedAuthor()
    const seeded = await seedPost({ authorId: author })
    await seedRevision(seeded.id, 1)

    const res = await call(adminPostsRouter.listRevisions, { id: String(seeded.id) }, { context: authorCtx(author) })

    expect(res.revisions).toHaveLength(1)
  })

  it('answers NOT_FOUND when another author lists the post revisions', async () => {
    const author = await seedAuthor()
    const other = await seedAuthor()
    const seeded = await seedPost({ authorId: author })
    await seedRevision(seeded.id, 1)

    await expect(
      call(adminPostsRouter.listRevisions, { id: String(seeded.id) }, { context: authorCtx(other) }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

describe('adminPostsRouter.saveDraft', () => {
  it('saves a real draft revision and audits post_draft_saved', async () => {
    const admin = await seedAdmin()
    const seeded = await seedPost()

    const res = (await call(
      adminPostsRouter.saveDraft,
      { id: String(seeded.id), body: emptyLexicalBody(), expectedClientRevisionToken: null },
      { context: adminCtx(admin) },
    )) as { status: string; revision?: { id: string; status: string } }
    expect(res.status).toBe('saved')
    expect(res.revision?.status).toBe('draft')

    await flushAuditLog()
    const rows = await sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, 'post_draft_saved'))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ resourceType: 'post', resourceId: String(seeded.id), actorId: admin })
  })
})

describe('adminPostsRouter.upsertMeta — shared content metadata round trip', () => {
  it('maps every shared metadata field through persistence to the admin dto on create', async () => {
    const admin = await seedAdmin()

    const res = await call(
      adminPostsRouter.upsertMeta,
      {
        slug: 'metadata-round-trip',
        title: 'Metadata Round Trip',
        summary: 'The summary',
        cover: '/images/cover.png',
        og: '/images/og.png',
        published: true,
        commentsEnabled: false,
        webmentionsEnabled: false,
        showToc: true,
        showUpdated: true,
        contentLanguage: 'zh-Hant-TW',
        publishedAt: '2030-06-01T08:00:00.000Z',
        visible: false,
        pinnedAt: '2026-06-01T08:00:00.000Z',
        categoryId: null,
        tags: ['meta'],
        alias: ['meta-alias'],
      },
      { context: adminCtx(admin) },
    )

    expect(res.post).toMatchObject({
      title: 'Metadata Round Trip',
      summary: 'The summary',
      cover: '/images/cover.png',
      og: '/images/og.png',
      published: false,
      commentsEnabled: false,
      webmentionsEnabled: false,
      showToc: true,
      showUpdated: true,
      contentLanguage: 'zh-Hant-TW',
      publishedAt: '2030-06-01T08:00:00.000Z',
      visible: false,
      pinnedAt: '2026-06-01T08:00:00.000Z',
      tags: ['meta'],
      alias: ['meta-alias'],
    })

    const [row] = await sqliteOf(db).select().from(postTable).where(eq(postTable.slug, 'metadata-round-trip'))
    expect(row).toMatchObject({
      title: 'Metadata Round Trip',
      summary: 'The summary',
      cover: '/images/cover.png',
      og: '/images/og.png',
      published: false,
      commentsEnabled: false,
      webmentionsEnabled: false,
      showToc: true,
      showUpdated: true,
      contentLanguage: 'zh-Hant-TW',
      visible: false,
      alias: ['meta-alias'],
    })
    expect(row!.publishedAt!.toISOString()).toBe('2030-06-01T08:00:00.000Z')
    expect(row!.pinnedAt!.toISOString()).toBe('2026-06-01T08:00:00.000Z')
  })

  it('applies the per-field update semantics over the created row', async () => {
    const admin = await seedAdmin()
    const created = await call(
      adminPostsRouter.upsertMeta,
      {
        slug: 'metadata-update',
        title: 'Metadata Update',
        summary: 'The summary',
        cover: '/images/cover.png',
        og: '/images/og.png',
        commentsEnabled: false,
        webmentionsEnabled: false,
        showToc: true,
        showUpdated: true,
        contentLanguage: 'zh-Hant-TW',
        publishedAt: '2030-06-01T08:00:00.000Z',
        visible: false,
        pinnedAt: '2026-06-01T08:00:00.000Z',
        tags: ['meta'],
        alias: ['meta-alias'],
      },
      { context: adminCtx(admin) },
    )

    const updated = await call(
      adminPostsRouter.upsertMeta,
      {
        id: created.post.id,
        title: 'Metadata Update',
        summary: 'Changed summary',
        og: null,
        commentsEnabled: true,
        showToc: false,
        contentLanguage: '',
        publishedAt: null,
        visible: true,
        pinnedAt: null,
        tags: [],
        alias: [],
      },
      { context: adminCtx(admin) },
    )

    expect(updated.post).toMatchObject({
      summary: 'Changed summary',
      cover: '',
      og: null,
      commentsEnabled: true,
      webmentionsEnabled: false,
      showToc: false,
      showUpdated: true,
      contentLanguage: null,
      published: false,
      visible: true,
      pinnedAt: null,
      tags: [],
      alias: [],
    })
  })
})

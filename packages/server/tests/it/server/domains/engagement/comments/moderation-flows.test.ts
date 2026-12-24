import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { makeCommentBody } from '@kobato/api/tests/utils/catalog'
import { comment } from '@kobato/db/sqlite/schema/comment'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { post } from '@kobato/db/sqlite/schema/post'
import { user } from '@kobato/db/sqlite/schema/user'
import { flushAuditLog } from '@kobato/server/domains/audit/batcher'
import {
  cancelOwnCommentDeletion,
  editOwnComment,
  requestOwnCommentDeletion,
  resolveCommentDeleteRequest,
} from '@kobato/server/domains/engagement/comments/moderate'
import { toActor } from '@kobato/server/domains/identity/service'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
  initAllBatchers(getTestDatabaseHandle())
})

afterEach(async () => {
  await resetAllBatchers()
})

async function seedVisitor(opts: Partial<typeof user.$inferInsert> = {}): Promise<number> {
  const rows = await db
    .insert(user)
    .values({
      name: opts.name ?? 'Alice',
      email: opts.email ?? `alice-${Date.now()}-${Math.random()}@example.com`,
      password: 'hashed',
      role: 'visitor',
      ...opts,
    })
    .returning({ id: user.id })
  return rows[0]!.id
}

async function seedPost(title: string, slug: string): Promise<number> {
  const rows = await db
    .insert(post)
    .values({
      slug,
      title,
      summary: '',
      published: true,
      publishedRevisionId: 1,
    })
    .returning({ id: post.id })
  return rows[0]!.id
}

async function seedComment(opts: Partial<typeof comment.$inferInsert> = {}): Promise<number> {
  const rows = await db
    .insert(comment)
    .values({
      type: opts.type ?? 'post',
      ownerId: opts.ownerId ?? 1,
      userId: opts.userId ?? 1,
      content: opts.content ?? 'hello',
      body: opts.body ?? makeCommentBody('hello'),
      rid: opts.rid ?? 0,
      rootId: opts.rootId ?? 0,
      isPending: opts.isPending ?? false,
      ...opts,
    })
    .returning({ id: comment.id })
  return rows[0]!.id
}

function ctxFor(userId: number) {
  return makeAuthedCtx({ userId: String(userId), role: 'visitor', db })
}

async function seedAdmin(opts: Partial<typeof user.$inferInsert> = {}): Promise<number> {
  return seedVisitor({
    name: 'Admin',
    email: `admin-${Date.now()}-${Math.random()}@example.com`,
    role: 'admin',
    ...opts,
  })
}

function adminCtxFor(adminId: number) {
  return makeAuthedCtx({ userId: String(adminId), role: 'admin', db })
}

const EDITED_BODY = makeCommentBody('edited body')

async function auditRowsFor(action: string) {
  await flushAuditLog()
  return db.select().from(auditLog).where(eq(auditLog.action, action))
}

describe('editOwnComment — update-own flow with the reply edit lock', () => {
  it('edits the owned comment and audits comment_own_updated', async () => {
    const u = await seedVisitor({ name: 'U1', email: 'u1@x.com' })
    const pid = await seedPost('Edit Flow Post', 'edit-flow-post')
    const cid = await seedComment({ userId: u, ownerId: pid, type: 'post' })

    const ctx = ctxFor(u)
    const updated = await editOwnComment(
      db,
      String(cid),
      EDITED_BODY,
      toActor(ctx.viewer!),
      ctx,
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )

    expect(updated.id).toBe(cid)
    expect(JSON.stringify(updated.body)).toContain('edited body')

    const rows = await auditRowsFor('comment_own_updated')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.resourceType).toBe('comment')
    expect(rows[0]!.resourceId).toBe(String(cid))
    expect(rows[0]!.actorId).toBe(u)
  })

  it('rejects with NOT_FOUND when the comment belongs to somebody else', async () => {
    const owner = await seedVisitor({ name: 'U2', email: 'u2@x.com' })
    const stranger = await seedVisitor({ name: 'U3', email: 'u3@x.com' })
    const pid = await seedPost('Foreign Edit Post', 'foreign-edit-post')
    const cid = await seedComment({ userId: owner, ownerId: pid, type: 'post' })

    const ctx = ctxFor(stranger)
    await expect(
      editOwnComment(
        db,
        String(cid),
        EDITED_BODY,
        toActor(ctx.viewer!),
        ctx,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
      ),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      descriptor: { messageKey: 'error.api.notFound' },
    })
  })

  it('rejects with CONFLICT when a delete request is pending', async () => {
    const u = await seedVisitor({ name: 'U4', email: 'u4@x.com' })
    const pid = await seedPost('Delete Requested Edit', 'delete-requested-edit')
    const cid = await seedComment({
      userId: u,
      ownerId: pid,
      type: 'post',
      deleteRequestedAt: new Date(),
      deleteRequestedBy: u,
    })

    const ctx = ctxFor(u)
    await expect(
      editOwnComment(
        db,
        String(cid),
        EDITED_BODY,
        toActor(ctx.viewer!),
        ctx,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
      ),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      descriptor: { messageKey: 'comments.error.deleteRequested' },
    })
  })

  it('rejects with CONFLICT once an approved reply exists (the edit lock)', async () => {
    const u = await seedVisitor({ name: 'U5', email: 'u5@x.com' })
    const pid = await seedPost('Replied Edit Post', 'replied-edit-post')
    const cid = await seedComment({ userId: u, ownerId: pid, type: 'post' })
    await seedComment({ userId: u, ownerId: pid, type: 'post', rid: cid, rootId: cid, isPending: false })

    const ctx = ctxFor(u)
    await expect(
      editOwnComment(
        db,
        String(cid),
        EDITED_BODY,
        toActor(ctx.viewer!),
        ctx,
        requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
      ),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      descriptor: { messageKey: 'comments.error.hasReplies' },
    })

    const [row] = await db.select().from(comment).where(eq(comment.id, cid))
    expect(row!.content).toBe('hello')
    expect(await auditRowsFor('comment_own_updated')).toHaveLength(0)
  })

  it('still allows the edit when the only replies are pending or deleted', async () => {
    const u = await seedVisitor({ name: 'U6', email: 'u6@x.com' })
    const pid = await seedPost('Pending Reply Edit', 'pending-reply-edit')
    const cid = await seedComment({ userId: u, ownerId: pid, type: 'post' })
    await seedComment({ userId: u, ownerId: pid, type: 'post', rid: cid, rootId: cid, isPending: true })
    await seedComment({
      userId: u,
      ownerId: pid,
      type: 'post',
      rid: cid,
      rootId: cid,
      isPending: false,
      deletedAt: new Date(),
    })

    const ctx = ctxFor(u)
    const updated = await editOwnComment(
      db,
      String(cid),
      EDITED_BODY,
      toActor(ctx.viewer!),
      ctx,
      requireBlogSettingsSection('siteIdentity', getBlogSettingsBundleSync()),
    )
    expect(JSON.stringify(updated.body)).toContain('edited body')
  })
})

describe('resolveCommentDeleteRequest — admin delete-request state machine', () => {
  it('approve soft-deletes the comment and audits comment_delete_request_approved', async () => {
    const u = await seedVisitor({ name: 'U7', email: 'u7@x.com' })
    const pid = await seedPost('Approve Deletion Post', 'approve-deletion-post')
    const cid = await seedComment({
      userId: u,
      ownerId: pid,
      type: 'post',
      deleteRequestedAt: new Date(),
      deleteRequestedBy: u,
    })

    const admin = await seedAdmin()
    await resolveCommentDeleteRequest(db, String(cid), true, adminCtxFor(admin))

    const [row] = await db.select().from(comment).where(eq(comment.id, cid))
    expect(row!.deletedAt).not.toBeNull()
    expect(row!.deleteRequestedAt).not.toBeNull()

    const rows = await auditRowsFor('comment_delete_request_approved')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.resourceType).toBe('comment')
    expect(rows[0]!.resourceId).toBe(String(cid))
  })

  it('reject clears the delete request and audits comment_delete_request_rejected', async () => {
    const u = await seedVisitor({ name: 'U8', email: 'u8@x.com' })
    const pid = await seedPost('Reject Deletion Post', 'reject-deletion-post')
    const cid = await seedComment({
      userId: u,
      ownerId: pid,
      type: 'post',
      deleteRequestedAt: new Date(),
      deleteRequestedBy: u,
    })

    const admin = await seedAdmin()
    await resolveCommentDeleteRequest(db, String(cid), false, adminCtxFor(admin))

    const [row] = await db.select().from(comment).where(eq(comment.id, cid))
    expect(row!.deletedAt).toBeNull()
    expect(row!.deleteRequestedAt).toBeNull()
    expect(row!.deleteRequestedBy).toBeNull()

    const rows = await auditRowsFor('comment_delete_request_rejected')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.resourceType).toBe('comment')
    expect(rows[0]!.resourceId).toBe(String(cid))
  })

  it('rejects with NOT_FOUND when the comment does not exist', async () => {
    const admin = await seedAdmin()
    await expect(resolveCommentDeleteRequest(db, '424242', true, adminCtxFor(admin))).rejects.toMatchObject({
      code: 'NOT_FOUND',
      descriptor: { messageKey: 'comments.error.notFound' },
    })
  })

  it('rejects with CONFLICT when there is no pending delete request', async () => {
    const u = await seedVisitor({ name: 'U9', email: 'u9@x.com' })
    const pid = await seedPost('No Request Post', 'no-request-post')
    const cid = await seedComment({ userId: u, ownerId: pid, type: 'post' })

    const admin = await seedAdmin()
    await expect(resolveCommentDeleteRequest(db, String(cid), true, adminCtxFor(admin))).rejects.toMatchObject({
      code: 'CONFLICT',
      descriptor: { messageKey: 'comments.error.noPendingDelete' },
    })

    const [row] = await db.select().from(comment).where(eq(comment.id, cid))
    expect(row!.deletedAt).toBeNull()
    expect(await auditRowsFor('comment_delete_request_approved')).toHaveLength(0)
  })
})

describe('requestOwnCommentDeletion — visitor delete-request flow', () => {
  it('flags the owned comment and audits comment_delete_requested', async () => {
    const u = await seedVisitor({ name: 'U10', email: 'u10@x.com' })
    const pid = await seedPost('Request Deletion Post', 'request-deletion-post')
    const cid = await seedComment({ userId: u, ownerId: pid, type: 'post' })

    const ctx = ctxFor(u)
    const updated = await requestOwnCommentDeletion(db, String(cid), toActor(ctx.viewer!), ctx)

    expect(updated.id).toBe(cid)
    expect(updated.deleteRequestedAt).not.toBeNull()
    expect(updated.deleteRequestedBy).toBe(u)

    const rows = await auditRowsFor('comment_delete_requested')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.resourceType).toBe('comment')
    expect(rows[0]!.resourceId).toBe(String(cid))
    expect(rows[0]!.actorId).toBe(u)
  })

  it('is an idempotent no-op when the flag is already set — no rewrite, no duplicate audit', async () => {
    const u = await seedVisitor({ name: 'U11', email: 'u11@x.com' })
    const pid = await seedPost('Request Deletion Twice', 'request-deletion-twice')
    const cid = await seedComment({ userId: u, ownerId: pid, type: 'post' })

    const ctx = ctxFor(u)
    const first = await requestOwnCommentDeletion(db, String(cid), toActor(ctx.viewer!), ctx)
    const second = await requestOwnCommentDeletion(db, String(cid), toActor(ctx.viewer!), ctx)

    expect(second.deleteRequestedAt).toEqual(first.deleteRequestedAt)
    expect(await auditRowsFor('comment_delete_requested')).toHaveLength(1)
  })

  it('rejects with NOT_FOUND when the comment belongs to somebody else', async () => {
    const owner = await seedVisitor({ name: 'U12', email: 'u12@x.com' })
    const stranger = await seedVisitor({ name: 'U13', email: 'u13@x.com' })
    const pid = await seedPost('Foreign Request Post', 'foreign-request-post')
    const cid = await seedComment({ userId: owner, ownerId: pid, type: 'post' })

    const ctx = ctxFor(stranger)
    await expect(requestOwnCommentDeletion(db, String(cid), toActor(ctx.viewer!), ctx)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      descriptor: { messageKey: 'error.api.notFound' },
    })

    const [row] = await db.select().from(comment).where(eq(comment.id, cid))
    expect(row!.deleteRequestedAt).toBeNull()
    expect(await auditRowsFor('comment_delete_requested')).toHaveLength(0)
  })
})

describe('cancelOwnCommentDeletion — visitor cancel-delete-request flow', () => {
  it('clears the pending request and audits comment_delete_request_cancelled', async () => {
    const u = await seedVisitor({ name: 'U14', email: 'u14@x.com' })
    const pid = await seedPost('Cancel Deletion Post', 'cancel-deletion-post')
    const cid = await seedComment({ userId: u, ownerId: pid, type: 'post' })

    const ctx = ctxFor(u)
    await requestOwnCommentDeletion(db, String(cid), toActor(ctx.viewer!), ctx)
    const updated = await cancelOwnCommentDeletion(db, String(cid), toActor(ctx.viewer!), ctx)

    expect(updated.id).toBe(cid)
    expect(updated.deleteRequestedAt).toBeNull()
    expect(updated.deleteRequestedBy).toBeNull()

    const rows = await auditRowsFor('comment_delete_request_cancelled')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.resourceType).toBe('comment')
    expect(rows[0]!.resourceId).toBe(String(cid))
    expect(rows[0]!.actorId).toBe(u)
  })

  it('rejects with CONFLICT when there is no pending delete request', async () => {
    const u = await seedVisitor({ name: 'U15', email: 'u15@x.com' })
    const pid = await seedPost('No Request Cancel Post', 'no-request-cancel-post')
    const cid = await seedComment({ userId: u, ownerId: pid, type: 'post' })

    const ctx = ctxFor(u)
    await expect(cancelOwnCommentDeletion(db, String(cid), toActor(ctx.viewer!), ctx)).rejects.toMatchObject({
      code: 'CONFLICT',
      descriptor: { messageKey: 'comments.error.withdrawFailed' },
    })
    expect(await auditRowsFor('comment_delete_request_cancelled')).toHaveLength(0)
  })

  it('rejects with NOT_FOUND when the comment belongs to somebody else', async () => {
    const owner = await seedVisitor({ name: 'U16', email: 'u16@x.com' })
    const stranger = await seedVisitor({ name: 'U17', email: 'u17@x.com' })
    const pid = await seedPost('Foreign Cancel Post', 'foreign-cancel-post')
    const cid = await seedComment({
      userId: owner,
      ownerId: pid,
      type: 'post',
      deleteRequestedAt: new Date(),
      deleteRequestedBy: owner,
    })

    const ctx = ctxFor(stranger)
    await expect(cancelOwnCommentDeletion(db, String(cid), toActor(ctx.viewer!), ctx)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      descriptor: { messageKey: 'error.api.notFound' },
    })

    const [row] = await db.select().from(comment).where(eq(comment.id, cid))
    expect(row!.deleteRequestedAt).not.toBeNull()
    expect(await auditRowsFor('comment_delete_request_cancelled')).toHaveLength(0)
  })
})

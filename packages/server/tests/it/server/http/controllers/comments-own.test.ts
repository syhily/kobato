import { makeCommentBody } from '@kobato/api/tests/utils/catalog'
import { comment } from '@kobato/db/sqlite/schema/comment'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { post } from '@kobato/db/sqlite/schema/post'
import { user } from '@kobato/db/sqlite/schema/user'
import { commentsAuthedRouter } from '@kobato/server/http/controllers/account/comments-authed.controller'
import { resetTaskQueues } from '@kobato/server/infra/task-queue-registry'
import { drainRuntimeTasks } from '@kobato/server/tests/utils/drain-tasks'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import { call } from '@orpc/server'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
  resetTaskQueues()
})

afterEach(async () => {
  await drainRuntimeTasks()
  resetTaskQueues()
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
  return rows[0].id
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
  return rows[0].id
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
  return rows[0].id
}

function ctxFor(userId: number) {
  return makeAuthedCtx({ userId: String(userId), role: 'visitor', db })
}

async function auditRowsFor(action: string) {
  await drainRuntimeTasks()
  return db.select().from(auditLog).where(eq(auditLog.action, action))
}

describe('commentsAuthedRouter own comment mutations — wire and audit boundary', () => {
  it('requestDeleteOwn records comment_delete_requested once across the idempotent no-op', async () => {
    const u = await seedVisitor()
    const pid = await seedPost('Delete Audit Post', 'delete-audit-post')
    const cid = await seedComment({ userId: u, ownerId: pid, type: 'post' })
    const ctx = ctxFor(u)

    const first = await call(commentsAuthedRouter.requestDeleteOwn, { commentId: String(cid) }, { context: ctx })
    const second = await call(commentsAuthedRouter.requestDeleteOwn, { commentId: String(cid) }, { context: ctx })

    expect(first.comment.deleteRequestedAt).not.toBeNull()
    expect(second.comment.deleteRequestedAt).toBe(first.comment.deleteRequestedAt)
    const rows = await auditRowsFor('comment_delete_requested')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ actorId: u, resourceType: 'comment', resourceId: String(cid) })
  })

  it('cancelDeleteOwn clears the flag and records comment_delete_request_cancelled', async () => {
    const u = await seedVisitor()
    const pid = await seedPost('Cancel Audit Post', 'cancel-audit-post')
    const cid = await seedComment({ userId: u, ownerId: pid, type: 'post' })
    const ctx = ctxFor(u)

    await call(commentsAuthedRouter.requestDeleteOwn, { commentId: String(cid) }, { context: ctx })
    const res = await call(commentsAuthedRouter.cancelDeleteOwn, { commentId: String(cid) }, { context: ctx })

    expect(res.comment.deleteRequestedAt).toBeNull()
    expect(await auditRowsFor('comment_delete_request_cancelled')).toHaveLength(1)
  })

  it('updateOwn edits an owned comment and records comment_own_updated with the numeric actor id', async () => {
    const u = await seedVisitor()
    const pid = await seedPost('Own Edit Post', 'own-edit-post')
    const cid = await seedComment({ userId: u, ownerId: pid, type: 'post' })

    const body = makeCommentBody('edited body')
    const res = await call(commentsAuthedRouter.updateOwn, { commentId: String(cid), body }, { context: ctxFor(u) })

    expect(res.comment.userId).toBe(String(u))
    expect(res.comment.body).toContain('edited body')
    const rows = await auditRowsFor('comment_own_updated')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ actorId: u, actorRole: 'visitor', resourceId: String(cid) })
  })

  it('does not record audit when a stranger edits another user comment', async () => {
    const owner = await seedVisitor()
    const stranger = await seedVisitor()
    const pid = await seedPost('Foreign Edit Post', 'foreign-edit-post')
    const cid = await seedComment({ userId: owner, ownerId: pid, type: 'post' })

    await expect(
      call(
        commentsAuthedRouter.updateOwn,
        { commentId: String(cid), body: makeCommentBody('hijack') },
        { context: ctxFor(stranger) },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    expect(await auditRowsFor('comment_own_updated')).toHaveLength(0)
  })
})

import { tag } from '@kobato/db/sqlite/schema/taxonomy'
import { user } from '@kobato/db/sqlite/schema/user'
import { flushAuditLog } from '@kobato/server/domains/audit/batcher'
import { adminTagsRouter } from '@kobato/server/http/controllers/admin/tags.controller'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import { authorSession, emptySession } from '@kobato/server/tests/utils/session'
import { createRpcApp, rpcFailure, rpcPost } from '@kobato/server/tests/utils/tus-harness'
import { call } from '@orpc/server'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

let adminId = 0

async function seedAdmin(): Promise<number> {
  const [row] = await db
    .insert(user)
    .values({ name: 'Admin', email: 'admin@example.com', password: 'hashed', role: 'admin' })
    .returning({ id: user.id })
  return row.id
}

function adminCtx() {
  return makeAuthedCtx({ userId: String(adminId), role: 'admin', db })
}

async function seedTag(name: string, slug: string): Promise<number> {
  const [row] = await db.insert(tag).values({ name, slug }).returning({ id: tag.id })
  return row.id
}

beforeEach(async () => {
  await clearAllTables(db)
  initAllBatchers(getTestDatabaseHandle())
  adminId = await seedAdmin()
})

afterEach(async () => {
  await flushAuditLog()
  await resetAllBatchers()
})

describe('adminTagsRouter.list', () => {
  it('returns seeded tags matching the query with total and hasMore', async () => {
    const id = await seedTag('Tag A', 'tag-a')

    const res = await call(adminTagsRouter.list, { q: 'Tag', offset: 0, limit: 20 }, { context: adminCtx() })
    expect(res.total).toBe(1)
    expect(res.hasMore).toBe(false)
    expect(res.tags).toHaveLength(1)
    expect(res.tags[0]).toMatchObject({ id: String(id), name: 'Tag A', slug: 'tag-a', postCount: 0 })
  })
})

describe('adminTagsRouter.upsert', () => {
  it('creates a real tag row and returns its DTO', async () => {
    const res = await call(adminTagsRouter.upsert, { name: 'Tag B' }, { context: adminCtx() })

    expect(res.tag).toMatchObject({ name: 'Tag B', slug: 'tag-b', postCount: 0 })
    const rows = await db.select().from(tag).where(eq(tag.name, 'Tag B'))
    expect(rows).toHaveLength(1)
    expect(rows[0]!.slug).toBe('tag-b')
  })
})

describe('adminTagsRouter.delete', () => {
  it('throws NOT_FOUND for a missing tag id', async () => {
    await expect(call(adminTagsRouter.delete, { id: '999' }, { context: adminCtx() })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })

  it('removes the row and resolves to undefined on success', async () => {
    const id = await seedTag('Tag C', 'tag-c')

    const res = await call(adminTagsRouter.delete, { id: String(id) }, { context: adminCtx() })
    expect(res).toBeUndefined()

    const remaining = await db.select().from(tag).where(eq(tag.id, id))
    expect(remaining).toHaveLength(0)
  })
})

describe('admin.tags wire role matrix', () => {
  it('allows anonymous reads to be rejected with 401 on protected tag routes', async () => {
    const { app, csrf } = createRpcApp(db, emptySession())
    const res = await rpcPost(app, '/rpc/admin/tags/list', csrf, { q: '', offset: 0, limit: 20 })
    expect(res.status).toBe(401)
  })

  it('lets an author both create and update tags but forbids deleting them', async () => {
    const { app, csrf } = createRpcApp(db, authorSession())
    const createRes = await rpcPost(app, '/rpc/admin/tags/upsert', csrf, { name: 'Author Tag' })
    expect(createRes.status).toBe(200)
    const created = await db.select().from(tag).where(eq(tag.name, 'Author Tag'))
    expect(created).toHaveLength(1)

    const updateRes = await rpcPost(app, '/rpc/admin/tags/upsert', csrf, {
      id: String(created[0]!.id),
      name: 'Author Tag Renamed',
    })
    expect(updateRes.status).toBe(200)

    const deleteRes = await rpcPost(app, '/rpc/admin/tags/delete', csrf, { id: String(created[0]!.id) })
    expect(deleteRes.status).toBe(403)
    const failure = await rpcFailure(deleteRes)
    expect(failure.code).toBe('FORBIDDEN')
  })
})

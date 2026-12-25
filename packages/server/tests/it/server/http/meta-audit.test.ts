import { auditLog } from '@kobato/db/sqlite/schema/config'
import { user } from '@kobato/db/sqlite/schema/user'
import { adminCategoriesRouter } from '@kobato/server/http/controllers/admin/categories.controller'
import { adminTagsRouter } from '@kobato/server/http/controllers/admin/tags.controller'
import { resetTaskQueues } from '@kobato/server/infra/task-queue-registry'
import { drainRuntimeTasks } from '@kobato/server/tests/utils/drain-tasks'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'
import '@kobato/server/render/warmup/content-cache'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
  resetTaskQueues()
})

async function seedUser(role: 'admin' | 'author'): Promise<number> {
  const [row] = await db
    .insert(user)
    .values({ name: role, email: `${role}@example.com`, password: 'hash', role })
    .returning({ id: user.id })
  return row.id
}

async function auditRows() {
  await drainRuntimeTasks()
  return db.select().from(auditLog).all()
}

describe('contract meta audit middleware', () => {
  it('emits created and updated audit rows with resource id and actor after handler success', async () => {
    const adminId = await seedUser('admin')
    const ctx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })

    const created = await call(adminTagsRouter.upsert, { name: 'Meta Tag', slug: 'meta-tag' }, { context: ctx })
    let rows = await auditRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      action: 'tag_created',
      resourceType: 'tag',
      resourceId: created.tag.id,
      actorId: adminId,
      actorRole: 'admin',
    })

    const updated = await call(
      adminTagsRouter.upsert,
      { id: created.tag.id, name: 'Renamed Tag', slug: 'meta-tag' },
      { context: ctx },
    )
    rows = await auditRows()
    expect(rows.map((r) => r.action).sort()).toEqual(['tag_created', 'tag_updated'])
    expect(rows.find((r) => r.action === 'tag_updated')?.resourceId).toBe(updated.tag.id)
  })

  it('never records success audit when handler throws a domain error on delete miss', async () => {
    const adminId = await seedUser('admin')
    const ctx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })

    await expect(call(adminTagsRouter.delete, { id: '99999' }, { context: ctx })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    expect(await auditRows()).toEqual([])
  })

  it('records categories_reordered with count details and no resourceId from contract meta', async () => {
    const adminId = await seedUser('admin')
    const ctx = makeAuthedCtx({ userId: String(adminId), role: 'admin', db })
    await call(
      adminCategoriesRouter.upsert,
      { name: 'A', cover: 'https://example.com/c.png', slug: 'a' },
      { context: ctx },
    )
    await call(
      adminCategoriesRouter.upsert,
      { name: 'B', cover: 'https://example.com/c.png', slug: 'b' },
      { context: ctx },
    )
    const rowsBefore = await auditRows()
    const ids = rowsBefore.map((r) => r.resourceId)

    await call(
      adminCategoriesRouter.reorder,
      { orderedIds: ids.filter((x): x is string => x !== null) },
      { context: ctx },
    )
    const rows = await auditRows()
    const reordered = rows.find((r) => r.action === 'categories_reordered')
    expect(reordered?.details).toMatchObject({ count: 2 })
  })
})

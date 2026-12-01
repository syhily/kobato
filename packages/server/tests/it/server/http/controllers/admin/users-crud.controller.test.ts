import { sqliteOf } from '@kobato/db/sqlite/database'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { getDatabaseHandle } from '@kobato/server/bootstrap/db-lifecycle'
import { flushAuditLog } from '@kobato/server/domains/audit/services/batcher'
import { adminUsersCrudRouter } from '@kobato/server/http/controllers/admin/users-crud.controller'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import { call } from '@orpc/server'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
  initAllBatchers(getDatabaseHandle())
})

afterEach(async () => {
  await resetAllBatchers()
})

async function seedUser(opts: Partial<typeof userTable.$inferInsert> = {}): Promise<number> {
  const rows = await sqliteOf(db)
    .insert(userTable)
    .values({
      name: opts.name ?? 'Alice',
      email: opts.email ?? `alice-${Math.random().toString(36).slice(2)}@example.com`,
      password: 'hashed',
      role: opts.role ?? 'visitor',
      ...opts,
    })
    .returning({ id: userTable.id })
  return rows[0]!.id
}

async function userRow(id: number): Promise<typeof userTable.$inferSelect> {
  const rows = await sqliteOf(db).select().from(userTable).where(eq(userTable.id, id))
  return rows[0]!
}

describe('admin users-crud controller', () => {
  describe('update', () => {
    it('accepts a valid HTTPS link and persists the patch', async () => {
      const id = await seedUser()

      const res = await call(
        adminUsersCrudRouter.update,
        { id: String(id), name: 'Alice', link: 'https://example.com' },
        { context: makeAuthedCtx({ role: 'admin', db }) },
      )

      expect(res).toEqual({ success: true })
      const row = await userRow(id)
      expect(row.name).toBe('Alice')
      expect(row.link).toBe('https://example.com')

      await flushAuditLog()
      const auditRows = await sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, 'user_updated'))
      expect(auditRows).toHaveLength(1)
      expect(auditRows[0]!.resourceId).toBe(String(id))
    })

    it('rejects a javascript: scheme link with a validation error', async () => {
      const id = await seedUser()

      await expect(
        call(
          adminUsersCrudRouter.update,
          { id: String(id), link: 'javascript:alert(1)' },
          {
            context: makeAuthedCtx({ role: 'admin', db }),
          },
        ),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' })

      const awaited1 = await userRow(id)
      expect(awaited1.link).toBeNull()
    })

    it('clears the stored link and badge name when null is sent', async () => {
      const id = await seedUser({ link: 'https://keep.example.com', badgeName: 'VIP' })

      const res = await call(
        adminUsersCrudRouter.update,
        { id: String(id), link: null, badgeName: null },
        { context: makeAuthedCtx({ role: 'admin', db }) },
      )

      expect(res).toEqual({ success: true })
      const row = await userRow(id)
      expect(row.link).toBeNull()
      expect(row.badgeName).toBeNull()
    })

    it('patches only the fields present in the input', async () => {
      const id = await seedUser({ email: 'keep@example.com', link: 'https://keep.example.com' })

      const res = await call(
        adminUsersCrudRouter.update,
        { id: String(id), name: 'Alice' },
        { context: makeAuthedCtx({ role: 'admin', db }) },
      )

      expect(res).toEqual({ success: true })
      const row = await userRow(id)
      expect(row.name).toBe('Alice')
      expect(row.email).toBe('keep@example.com')
      expect(row.link).toBe('https://keep.example.com')
    })
  })
})

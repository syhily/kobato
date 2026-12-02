import { sqliteOf } from '@kobato/db/sqlite/database'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { user } from '@kobato/db/sqlite/schema/user'
import { assertArray, assertRecord } from '@kobato/server/tests/utils/assert'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'

const { auditLogRouter } = await import('@kobato/server/http/controllers/admin/audit.controller')

const db = getTestDb()

const ctx = makeAuthedCtx({ role: 'admin', db })

let seq = 0

async function seedUser(name: string): Promise<number> {
  const [row] = await sqliteOf(db)
    .insert(user)
    .values({ name, email: `user-${++seq}@example.com`, password: 'hashed', role: 'admin' })
    .returning({ id: user.id })
  return row.id
}

async function seedAuditRows(count: number, overrides: Partial<typeof auditLog.$inferInsert> = {}): Promise<void> {
  const values = Array.from({ length: count }, (_, i) => ({
    action: 'login',
    resourceType: 'session',
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)),
    ...overrides,
  }))
  for (let i = 0; i < values.length; i += 500) {
    await sqliteOf(db)
      .insert(auditLog)
      .values(values.slice(i, i + 500))
  }
}

beforeEach(async () => {
  await clearAllTables(db)
})

describe('auditLogRouter.list', () => {
  it('returns items with hasMore=false when all rows fit in the limit', async () => {
    await seedAuditRows(1)

    const result = await call(auditLogRouter.list, { offset: 0, limit: 20 }, { context: ctx })
    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toMatchObject({ action: 'login', resourceType: 'session', actorName: null })
    expect(result.total).toBe(1)
    expect(result.hasMore).toBe(false)
  })

  it('returns hasMore=true when more rows exist beyond the limit', async () => {
    await seedAuditRows(25)

    const result = await call(auditLogRouter.list, { offset: 0, limit: 20 }, { context: ctx })
    expect(result.items).toHaveLength(20)
    expect(result.total).toBe(25)
    expect(result.hasMore).toBe(true)
  })

  it('joins the actor name from the user table', async () => {
    const alice = await seedUser('Alice')
    await seedAuditRows(1, { actorId: alice, actorRole: 'admin' })

    const result = await call(auditLogRouter.list, { offset: 0, limit: 20 }, { context: ctx })
    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toMatchObject({ actorId: String(alice), actorName: 'Alice', actorRole: 'admin' })
  })

  it('rejects an invalid actorId with BAD_REQUEST', async () => {
    await expect(
      call(auditLogRouter.list, { offset: 0, limit: 20, actorId: 'not-valid' }, { context: ctx }),
    ).rejects.toThrow(/actorId/)
  })
})

describe('auditLogRouter.exportCsv', () => {
  it('returns a UTF-8 BOM CSV with headers', async () => {
    await seedAuditRows(1, { ipAddress: '127.0.0.1' })

    const csv = await call(auditLogRouter.exportCsv, { includeFullIp: false }, { context: ctx })
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain(
      'id,action,actorId,actorName,actorRole,resourceType,resourceId,details,ipAddress,userAgentMasked,createdAt',
    )
    expect(csv).toContain('1,login')
  })

  it('includes full IP when requested', async () => {
    await seedAuditRows(1, { ipAddress: '127.0.0.1' })

    const csv = await call(auditLogRouter.exportCsv, { includeFullIp: true }, { context: ctx })
    expect(csv).toContain('127.0.0.1')
  })

  it('rejects export when row count exceeds the limit', async () => {
    await seedAuditRows(10_001)

    await expect(call(auditLogRouter.exportCsv, { includeFullIp: false }, { context: ctx })).rejects.toThrow(/10000/)
  })

  it('rejects an invalid actorId with BAD_REQUEST', async () => {
    await expect(
      call(auditLogRouter.exportCsv, { actorId: 'not-valid', includeFullIp: false }, { context: ctx }),
    ).rejects.toThrow(/actorId/)
  })
})

describe('auditLogRouter.actors', () => {
  it('returns distinct actors as DTOs ordered by name', async () => {
    const bob = await seedUser('Bob')
    const alice = await seedUser('Alice')
    await seedAuditRows(1, { actorId: bob })
    await seedAuditRows(2, { actorId: alice })

    const result = await call(auditLogRouter.actors, undefined, { context: ctx })
    const actors = assertArray(result)
    expect(actors).toHaveLength(2)
    expect(actors[0]).toMatchObject({ actorId: String(alice), actorName: 'Alice' })
    expect(actors[1]).toMatchObject({ actorId: String(bob), actorName: 'Bob' })
    expect(typeof assertRecord(actors[0]).email).toBe('string')
    expect(typeof assertRecord(actors[1]).email).toBe('string')
  })
})

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { user } from '@kobato/db/sqlite/schema/user'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { beforeEach, describe, expect, it } from 'vitest'

const query = await import('@kobato/server/domains/audit/query')

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
})

let seq = 0

async function seedUser(name: string): Promise<number> {
  const [row] = await db
    .insert(user)
    .values({ name, email: `audit-query-${++seq}@example.com`, password: 'hashed', role: 'admin' })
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
    await db.insert(auditLog).values(values.slice(i, i + 500))
  }
}

describe('audit/services/query — listAuditLogPage', () => {
  it('returns items with total and hasMore=false when all rows fit in the limit', async () => {
    await seedAuditRows(1)

    const result = await query.listAuditLogPage(db, { offset: 0, limit: 20 }, getBlogSettingsBundleSync())
    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toMatchObject({ action: 'login', resourceType: 'session', actorName: null })
    expect(result.total).toBe(1)
    expect(result.hasMore).toBe(false)
  })

  it('returns hasMore=true when more rows exist beyond the limit', async () => {
    await seedAuditRows(25)

    const result = await query.listAuditLogPage(db, { offset: 0, limit: 20 }, getBlogSettingsBundleSync())
    expect(result.items).toHaveLength(20)
    expect(result.total).toBe(25)
    expect(result.hasMore).toBe(true)
  })

  it('joins the actor name from the user table', async () => {
    const alice = await seedUser('Alice')
    await seedAuditRows(1, { actorId: alice, actorRole: 'admin' })

    const result = await query.listAuditLogPage(db, { offset: 0, limit: 20 }, getBlogSettingsBundleSync())
    expect(result.items[0]).toMatchObject({ actorId: String(alice), actorName: 'Alice', actorRole: 'admin' })
  })

  it('applies the action filter', async () => {
    await seedAuditRows(2, { action: 'logout' })
    await seedAuditRows(1, { action: 'login' })

    const result = await query.listAuditLogPage(
      db,
      { offset: 0, limit: 20, action: 'login' },
      getBlogSettingsBundleSync(),
    )
    expect(result.total).toBe(1)
    expect(result.items[0]!.action).toBe('login')
  })

  it('treats dateTo as exclusive at the end of the given day', async () => {
    const day = new Date()
    day.setUTCDate(day.getUTCDate() - 2)
    const dayKey = day.toISOString().slice(0, 10)
    await seedAuditRows(1, {
      createdAt: new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 10, 0, 0)),
    })
    await seedAuditRows(1, {
      createdAt: new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + 1, 10, 0, 0)),
    })

    const result = await query.listAuditLogPage(
      db,
      {
        offset: 0,
        limit: 20,
        dateFrom: dayKey,
        dateTo: dayKey,
      },
      getBlogSettingsBundleSync(),
    )
    expect(result.total).toBe(1)
  })

  it('keeps a within-retention dateFrom exact and excludes rows older than it', async () => {
    const fromDay = new Date()
    fromDay.setUTCDate(fromDay.getUTCDate() - 3)
    await seedAuditRows(1, {
      createdAt: new Date(Date.UTC(fromDay.getUTCFullYear(), fromDay.getUTCMonth(), fromDay.getUTCDate() + 1, 12)),
    })
    await seedAuditRows(1, {
      createdAt: new Date(Date.UTC(fromDay.getUTCFullYear(), fromDay.getUTCMonth(), fromDay.getUTCDate() - 7, 12)),
    })

    const result = await query.listAuditLogPage(
      db,
      {
        offset: 0,
        limit: 20,
        dateFrom: fromDay.toISOString().slice(0, 10),
      },
      getBlogSettingsBundleSync(),
    )
    expect(result.total).toBe(1)
    expect(result.items).toHaveLength(1)
  })

  it('clamps dateFrom to the retention boundary', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      limits: { ...TEST_BLOG_SETTINGS_BUNDLE.limits!, auditLogDbRetentionDays: 7 },
    })
    await seedAuditRows(1, { createdAt: new Date('2020-01-01T00:00:00Z') })
    const result = await query.listAuditLogPage(
      db,
      { offset: 0, limit: 20, dateFrom: '2020-01-01' },
      getBlogSettingsBundleSync(),
    )
    expect(result.total).toBe(0)
  })

  it('ignores invalid date inputs and answers the unfiltered total', async () => {
    await seedAuditRows(2)

    const unfiltered = await query.listAuditLogPage(db, { offset: 0, limit: 20 }, getBlogSettingsBundleSync())
    const invalid = await query.listAuditLogPage(
      db,
      {
        offset: 0,
        limit: 20,
        dateFrom: 'not-a-date',
        dateTo: 'also-not-a-date',
      },
      getBlogSettingsBundleSync(),
    )
    expect(invalid.total).toBe(unfiltered.total)
    expect(invalid.items).toHaveLength(2)
  })

  it('rejects an invalid actorId with BAD_REQUEST and the audit descriptor', async () => {
    await expect(
      query.listAuditLogPage(db, { offset: 0, limit: 20, actorId: 'not-valid' }, getBlogSettingsBundleSync()),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      descriptor: { messageKey: 'audit.error.invalidActorId' },
    })
  })
})

describe('audit/services/query — exportAuditLogCsv', () => {
  it('returns a UTF-8 BOM CSV with headers', async () => {
    await seedAuditRows(1, { ipAddress: '127.0.0.1' })

    const csv = await query.exportAuditLogCsv(db, { includeFullIp: false }, getBlogSettingsBundleSync())
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain(
      'id,action,actorId,actorName,actorRole,resourceType,resourceId,details,ipAddress,userAgentMasked,createdAt',
    )
    expect(csv).toContain('1,login')
  })

  it('includes the full IP only when requested', async () => {
    await seedAuditRows(1, { ipAddress: '127.0.0.1' })

    const masked = await query.exportAuditLogCsv(db, { includeFullIp: false }, getBlogSettingsBundleSync())
    expect(masked).not.toContain('127.0.0.1')

    const full = await query.exportAuditLogCsv(db, { includeFullIp: true }, getBlogSettingsBundleSync())
    expect(full).toContain('127.0.0.1')
  })

  it('rejects the export when the row count exceeds the cap', async () => {
    await seedAuditRows(10_001)

    await expect(
      query.exportAuditLogCsv(db, { includeFullIp: false }, getBlogSettingsBundleSync()),
    ).rejects.toMatchObject({
      descriptor: { messageKey: 'audit.error.exportTooLarge', params: { max: 10_000 } },
    })
  })

  it('rejects an invalid actorId with BAD_REQUEST and the audit descriptor', async () => {
    await expect(
      query.exportAuditLogCsv(db, { actorId: 'not-valid', includeFullIp: false }, getBlogSettingsBundleSync()),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      descriptor: { messageKey: 'audit.error.invalidActorId' },
    })
  })
})

describe('audit/services/query — listAuditLogActors', () => {
  it('returns distinct actors as DTOs ordered by name', async () => {
    const bob = await seedUser('Bob')
    const alice = await seedUser('Alice')
    await seedAuditRows(1, { actorId: bob })
    await seedAuditRows(2, { actorId: alice })

    const actors = await query.listAuditLogActors(db)
    expect(actors).toHaveLength(2)
    expect(actors[0]).toMatchObject({ actorId: String(alice), actorName: 'Alice' })
    expect(actors[1]).toMatchObject({ actorId: String(bob), actorName: 'Bob' })
    expect(typeof actors[0]!.email).toBe('string')
  })

  it('returns an empty list when no audit rows exist', async () => {
    expect(await query.listAuditLogActors(db)).toEqual([])
  })
})

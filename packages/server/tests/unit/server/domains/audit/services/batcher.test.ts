import type { DatabaseHandle } from '@kobato/db/sqlite/database'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { databaseOf, sqliteOf } from '@kobato/db/sqlite/database'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { user } from '@kobato/db/sqlite/schema/user'
import { getDatabaseHandle } from '@kobato/server/bootstrap/db-lifecycle'
import { flushAuditLog, pushAuditEvent, replayDeadLetterAuditLog } from '@kobato/server/domains/audit/services/batcher'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { clearAllTables } from '@kobato/server/tests/utils/integration-db'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

let handle: DatabaseHandle

function makeEvent(
  overrides: Partial<Parameters<typeof pushAuditEvent>[0]> = {},
): Parameters<typeof pushAuditEvent>[0] {
  return {
    action: 'post.create',
    actorId: 1,
    actorRole: 'admin',
    resourceType: 'post',
    resourceId: '2',
    details: { foo: 'bar' },
    ipAddress: '127.0.0.1',
    userAgent: 'ua',
    createdAt: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  }
}

describe('audit batcher', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    await resetAllBatchers()
    handle = getDatabaseHandle()
    await clearAllTables(databaseOf(handle))
    sqliteOf(databaseOf(handle))
      .insert(user)
      .values({ name: 'Admin', email: 'admin@test.dev', password: 'x', role: 'admin' })
      .run()
    initAllBatchers(handle)
  })

  afterAll(async () => {
    await resetAllBatchers()
  })

  it('flushes an empty batch immediately', async () => {
    const result = await flushAuditLog()
    expect(result).toEqual({ committed: 0, deadLettered: 0 })
  })

  it('pushes and flushes events into audit_log', async () => {
    pushAuditEvent(makeEvent())
    const result = await flushAuditLog()
    expect(result).toEqual({ committed: 1, deadLettered: 0 })

    const rows = sqliteOf(databaseOf(handle)).select().from(auditLog).all()
    expect(rows).toHaveLength(1)
    expect(rows[0]!.action).toBe('post.create')
    expect(rows[0]!.actorId).toBe(1)
  })

  it('flushes multiple events as one batch', async () => {
    pushAuditEvent(makeEvent({ action: 'a' }))
    pushAuditEvent(makeEvent({ action: 'b' }))
    const result = await flushAuditLog()
    expect(result).toEqual({ committed: 2, deadLettered: 0 })
    expect(sqliteOf(databaseOf(handle)).select().from(auditLog).all()).toHaveLength(2)
  })

  it('falls back to per-row inserts when the batch fails (bad row dead-letters, good row commits)', async () => {
    pushAuditEvent(makeEvent({ action: 'good.action' }))
    pushAuditEvent(makeEvent({ action: unsafeCast<never>(null) }))

    const result = await flushAuditLog()

    expect(result.committed).toBe(1)
    expect(result.deadLettered).toBe(1)
    const rows = sqliteOf(databaseOf(handle)).select().from(auditLog).all()
    expect(rows).toHaveLength(1)
    expect(rows[0]!.action).toBe('good.action')
  })

  it('throws when pushing before initialization', async () => {
    await resetAllBatchers()
    expect(() => pushAuditEvent(makeEvent())).toThrow('not initialized')
  })

  it('replays dead-letter events (none on disk → no-op)', async () => {
    const result = await replayDeadLetterAuditLog('/nonexistent')
    expect(result.replayed).toBe(0)
  })
})

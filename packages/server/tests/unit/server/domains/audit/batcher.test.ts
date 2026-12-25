import type { DatabaseHandle } from '@kobato/db/sqlite/database'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { user } from '@kobato/db/sqlite/schema/user'
import { drainAuditLog, pushAuditEvent, replayDeadLetterAuditLog } from '@kobato/server/domains/audit/batcher'
import { disposeAllTaskQueues, resetTaskQueues } from '@kobato/server/infra/task-queue-registry'
import { clearAllTables, getTestDatabaseHandle } from '@kobato/server/tests/utils/integration-db'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

let handle: DatabaseHandle

function makeEvent(
  overrides: Partial<Parameters<typeof pushAuditEvent>[0]> = {},
): Parameters<typeof pushAuditEvent>[0] {
  return {
    action: 'post_created',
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
    resetTaskQueues()
    handle = getTestDatabaseHandle()
    await clearAllTables(handle.db)
    handle.db.insert(user).values({ name: 'Admin', email: 'admin@test.dev', password: 'x', role: 'admin' }).run()
    resetTaskQueues()
  })

  afterAll(async () => {
    resetTaskQueues()
  })

  it('flushes an empty batch immediately', async () => {
    const result = await drainAuditLog()
    expect(result).toEqual({ committed: 0, deadLettered: 0 })
  })

  it('pushes and flushes events into audit_log', async () => {
    pushAuditEvent(makeEvent())
    const result = await drainAuditLog()
    expect(result).toEqual({ committed: 1, deadLettered: 0 })

    const rows = handle.db.select().from(auditLog).all()
    expect(rows).toHaveLength(1)
    expect(rows[0].action).toBe('post_created')
    expect(rows[0].actorId).toBe(1)
  })

  it('flushes multiple events as one batch', async () => {
    pushAuditEvent(makeEvent({ action: 'login' }))
    pushAuditEvent(makeEvent({ action: 'logout' }))
    const result = await drainAuditLog()
    expect(result).toEqual({ committed: 2, deadLettered: 0 })
    expect(handle.db.select().from(auditLog).all()).toHaveLength(2)
  })

  it('falls back to per-row inserts when the batch fails (bad row dead-letters, good row commits)', async () => {
    pushAuditEvent(makeEvent({ action: 'search' }))
    pushAuditEvent(makeEvent({ action: testFixture<never>(null) }))

    const result = await drainAuditLog()

    expect(result.committed).toBe(1)
    expect(result.deadLettered).toBe(1)
    const rows = handle.db.select().from(auditLog).all()
    expect(rows).toHaveLength(1)
    expect(rows[0].action).toBe('search')
  })

  it('throws when pushing before initialization', async () => {
    await disposeAllTaskQueues()
    expect(() => pushAuditEvent(makeEvent())).toThrow('not active')
  })

  it('replays dead-letter events (none on disk → no-op)', async () => {
    const result = await replayDeadLetterAuditLog('/nonexistent')
    expect(result.replayed).toBe(0)
  })
})

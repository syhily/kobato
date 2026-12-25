import type { AuditContext } from '@kobato/server/domains/audit/types'
import type { RequestFacts } from '@kobato/server/infra/http/request-facts'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { buildAuditContext, recordAuditEvent, recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { clearCapturedLogs } from '@kobato/server/infra/logger'
import { resetTaskQueues } from '@kobato/server/infra/task-queue-registry'
import { drainRuntimeTasks } from '@kobato/server/tests/utils/drain-tasks'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

function makeRequestFacts(overrides: Partial<RequestFacts> = {}): RequestFacts {
  return {
    analyticsEventId: '00000000-0000-4000-8000-0000000000af',
    path: '/',
    userAgent: null,
    referer: null,
    acceptLanguage: null,
    purpose: null,
    cookie: null,
    clientHints: null,
    ...overrides,
  }
}

beforeEach(async () => {
  await clearAllTables(db)
  clearCapturedLogs()
})

afterEach(async () => {
  await drainRuntimeTasks()
  resetTaskQueues()
})

describe('audit/service', () => {
  describe('recordAuditEvent', () => {
    it('tags L3 fields and lands the row through the real batcher', async () => {
      resetTaskQueues()
      recordAuditEvent({
        action: 'post_deleted',
        resourceType: 'post',
        resourceId: '1',
        details: { email: 'user@example.com', title: 'Hello' },
      })
      await drainRuntimeTasks()

      const rows = await db.select().from(auditLog).where(eq(auditLog.action, 'post_deleted'))
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        resourceType: 'post',
        resourceId: '1',
        details: { email: '{E}user@example.com{/E}', title: 'Hello' },
      })
    })

    it('queues the event and lands the row only when flushed', async () => {
      resetTaskQueues()
      expect(() => recordAuditEvent({ action: 'post_deleted', resourceType: 'post' })).not.toThrow()
      expect(await db.select().from(auditLog)).toHaveLength(0)

      await drainRuntimeTasks()
      expect(await db.select().from(auditLog)).toHaveLength(1)
    })
  })

  describe('buildAuditContext', () => {
    it('extracts actor, role, ip and ua from AuditContext', () => {
      const context = testFixture<AuditContext>({
        viewer: { id: 1, role: 'admin' },
        clientAddress: '192.168.1.1',
        requestFacts: makeRequestFacts({ userAgent: 'TestBot/1.0' }),
      })

      const result = buildAuditContext(context)
      expect(result).toEqual({
        actorId: 1,
        actorRole: 'admin',
        ipAddress: '192.168.1.1',
        userAgent: 'TestBot/1.0',
      })
    })

    it('falls back to null for missing viewer or headers', () => {
      const context = testFixture<AuditContext>({
        viewer: null,
        clientAddress: '192.168.1.1',
        requestFacts: makeRequestFacts(),
      })

      const result = buildAuditContext(context)
      expect(result).toEqual({
        actorId: undefined,
        actorRole: null,
        ipAddress: '192.168.1.1',
        userAgent: null,
      })
    })
  })

  describe('recordAuditEventFromContext', () => {
    it('combines buildAuditContext and recordAuditEvent into one real row', async () => {
      resetTaskQueues()
      const [actor] = await db
        .insert(userTable)
        .values({ name: 'Author', email: `author-${crypto.randomUUID()}@example.com`, password: 'p', role: 'author' })
        .returning({ id: userTable.id })

      const context = testFixture<AuditContext>({
        viewer: { id: actor.id, role: 'author' },
        clientAddress: '10.0.0.1',
        requestFacts: makeRequestFacts({ userAgent: 'Mozilla/5.0' }),
      })

      recordAuditEventFromContext(context, {
        action: 'post_published',
        resourceType: 'post',
        resourceId: '7',
      })
      await drainRuntimeTasks()

      const rows = await db.select().from(auditLog).where(eq(auditLog.action, 'post_published'))
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        actorId: actor.id,
        actorRole: 'author',
        resourceType: 'post',
        resourceId: '7',
        ipAddress: '10.0.0.1',
        userAgent: 'Mozilla/5.0',
      })
    })
  })
})

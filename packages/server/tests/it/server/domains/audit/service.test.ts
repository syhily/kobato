import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { sqliteOf } from '@kobato/db/sqlite/database'
import { auditLog } from '@kobato/db/sqlite/schema/config'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { AuditContext } from '../../../../../src/domains/audit/types'
import type { RequestFacts } from '../../../../../src/infra/http/request-facts'

import { flushAuditLog } from '../../../../../src/domains/audit/services/batcher'
import {
  buildAuditContext,
  recordAuditEvent,
  recordAuditEventFromContext,
} from '../../../../../src/domains/audit/services/record'
import { initAllBatchers, resetAllBatchers } from '../../../../../src/infra/db/batcher-registry'
import { __clearLogCaptureForTests } from '../../../../../src/infra/logger'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '../../../../utils/integration-db'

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
  __clearLogCaptureForTests()
})

afterEach(async () => {
  await flushAuditLog()
  await resetAllBatchers()
})

describe('audit/service', () => {
  describe('recordAuditEvent', () => {
    it('tags L3 fields and lands the row through the real batcher', async () => {
      initAllBatchers(getTestDatabaseHandle())

      recordAuditEvent({
        action: 'post_deleted',
        resourceType: 'post',
        resourceId: '1',
        details: { email: 'user@example.com', title: 'Hello' },
      })
      await flushAuditLog()

      const rows = await sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, 'post_deleted'))
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        resourceType: 'post',
        resourceId: '1',
        details: { email: '{E}user@example.com{/E}', title: 'Hello' },
      })
    })

    it('queues the event and lands the row only when flushed', async () => {
      initAllBatchers(getTestDatabaseHandle())

      expect(() => recordAuditEvent({ action: 'post_deleted', resourceType: 'post' })).not.toThrow()
      expect(await sqliteOf(db).select().from(auditLog)).toHaveLength(0)

      await flushAuditLog()
      expect(await sqliteOf(db).select().from(auditLog)).toHaveLength(1)
    })
  })

  describe('buildAuditContext', () => {
    it('extracts actor, role, ip and ua from AuditContext', () => {
      const context = unsafeCast<AuditContext>({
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
      const context = unsafeCast<AuditContext>({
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
      initAllBatchers(getTestDatabaseHandle())

      const [actor] = await sqliteOf(db)
        .insert(userTable)
        .values({ name: 'Author', email: `author-${crypto.randomUUID()}@example.com`, password: 'p', role: 'author' })
        .returning({ id: userTable.id })

      const context = unsafeCast<AuditContext>({
        viewer: { id: actor!.id, role: 'author' },
        clientAddress: '10.0.0.1',
        requestFacts: makeRequestFacts({ userAgent: 'Mozilla/5.0' }),
      })

      recordAuditEventFromContext(context, {
        action: 'post_published',
        resourceType: 'post',
        resourceId: '7',
      })
      await flushAuditLog()

      const rows = await sqliteOf(db).select().from(auditLog).where(eq(auditLog.action, 'post_published'))
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        actorId: actor!.id,
        actorRole: 'author',
        resourceType: 'post',
        resourceId: '7',
        ipAddress: '10.0.0.1',
        userAgent: 'Mozilla/5.0',
      })
    })
  })
})

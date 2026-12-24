import type { Database } from '@kobato/db/sqlite/database'
import type { NewAuditLog } from '@kobato/db/sqlite/types'
import type { AuditEventInput, AuditEventRecord } from '@kobato/server/domains/audit/types'

import { idFromString } from '@kobato/api/floor/utils/id'
import { insertAuditLogRows } from '@kobato/db/sqlite/operations/system/audit-log'
import {
  BatchQueue,
  type FlushResult,
  replayDeadLetter,
  serializeDeadLetterJsonLines,
  writeDeadLetter,
} from '@kobato/server/infra/batch-queue'
import { AUDIT_DEAD_LETTER_PATH } from '@kobato/server/infra/data-paths'
import { jobDb, registerTaskQueue, requireTaskQueue } from '@kobato/server/infra/job-registry'
import { getLogger } from '@kobato/server/infra/logger'
import z from 'zod'

const log = getLogger('audit.batcher')

function deadLetterPath(): string {
  return AUDIT_DEAD_LETTER_PATH
}

/* oxlint-disable zod/prefer-string-schema-with-trim -- audit records preserve exact strings */
const auditEventRecordSchema: z.ZodType<AuditEventRecord> = z.object({
  action: z.string(),
  resourceType: z.string(),
  actorId: z
    .union([z.number(), z.string()])
    .nullish()
    .catch(() => undefined),
  actorRole: z
    .string()
    .nullish()
    .catch(() => undefined),
  resourceId: z
    .string()
    .nullish()
    .catch(() => undefined),
  details: z
    .record(z.string(), z.json())
    .optional()
    .catch(() => undefined),
  ipAddress: z
    .string()
    .nullish()
    .catch(() => undefined),
  userAgent: z
    .string()
    .nullish()
    .catch(() => undefined),
  createdAt: z
    .union([z.date(), z.string(), z.number()])
    .pipe(z.coerce.date())
    .optional()
    .catch(() => undefined),
})

function toRow(e: AuditEventRecord): NewAuditLog {
  return {
    action: e.action,
    actorId: e.actorId === null || e.actorId === undefined ? null : idFromString(e.actorId),
    actorRole: e.actorRole ?? null,
    resourceType: e.resourceType,
    resourceId: e.resourceId ?? null,
    details: e.details ?? null,
    ipAddress: e.ipAddress ?? null,
    userAgent: e.userAgent ?? null,
    createdAt: e.createdAt ?? new Date(),
  }
}

async function insertAuditPerRowFallback(events: AuditEventRecord[]): Promise<FlushResult> {
  const failedEvents: AuditEventRecord[] = []
  let successCount = 0

  for (const e of events) {
    try {
      insertAuditLogRows(jobDb(), [toRow(e)])
      successCount++
    } catch (rowErr) {
      failedEvents.push(e)
      log.error('single-row audit insert failed; queueing for dead-letter', {
        action: e.action,
        err: rowErr instanceof Error ? rowErr.message : String(rowErr),
      })
    }
  }

  if (failedEvents.length > 0) {
    log.warn('per-row fallback completed; writing failures to dead-letter', {
      successCount,
      failCount: failedEvents.length,
    })
    await writeDeadLetter(failedEvents, serializeDeadLetterJsonLines, deadLetterPath(), log)
  }

  return { committed: successCount, deadLettered: failedEvents.length }
}

const auditLogQueueToken = registerTaskQueue(
  'AuditLogBatcher',
  () =>
    new BatchQueue<AuditEventRecord, Database>(
      { flushIntervalMs: 500, flushThreshold: 50 },
      'audit.batcher',
      jobDb,
      (db, events) => {
        insertAuditLogRows(db, events.map(toRow))
      },
      async (events) => insertAuditPerRowFallback(events),
    ),
  {
    replayDeadLetter: () => replayDeadLetterAuditLog(),
  },
)

export function pushAuditEvent(event: AuditEventInput): void {
  requireTaskQueue(auditLogQueueToken).push(event)
}

export function drainAuditLog(): Promise<FlushResult> {
  return requireTaskQueue(auditLogQueueToken).drain()
}

export async function replayDeadLetterAuditLog(path?: string): Promise<{ replayed: number; failed: number }> {
  const queue = requireTaskQueue(auditLogQueueToken)
  return replayDeadLetter(path ?? deadLetterPath(), auditEventRecordSchema, (events) => queue.ingest(events), log)
}

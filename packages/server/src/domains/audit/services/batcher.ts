import type { Database } from '@kobato/db/sqlite/database'
import type { NewAuditLog } from '@kobato/db/sqlite/types'

import { idFromString } from '@kobato/api/floor/utils/id'
import { databaseOf } from '@kobato/db/sqlite/database'
import { insertAuditLogRows } from '@kobato/db/sqlite/operations/system/audit-log'

import type { AuditEventInput, AuditEventRecord } from '../types'

import { AUDIT_DEAD_LETTER_PATH } from '../../../infra/data-paths'
import { getBatcher, registerBatcher, requireBatcher } from '../../../infra/db/batcher-registry'
import { dateOrUndefined, idOrUndefined, recordOrUndefined, stringOrUndefined } from '../../../infra/db/field-decoder'
import {
  deserializeDeadLetterJsonLine,
  type FlushResult,
  InsertBatcher,
  replayDeadLetter,
  serializeDeadLetterJsonLines,
  writeDeadLetter,
} from '../../../infra/db/insert-batcher'
import { getLogger } from '../../../infra/logger'

const log = getLogger('audit.batcher')

function deadLetterPath(): string {
  return AUDIT_DEAD_LETTER_PATH
}

function deserializeFromDeadLetter(line: string): AuditEventRecord | null {
  return deserializeDeadLetterJsonLine(line, (raw) => {
    if (typeof raw.action !== 'string' || typeof raw.resourceType !== 'string') {
      return null
    }
    if (raw.createdAt !== undefined && dateOrUndefined(raw.createdAt) === undefined) {
      return null
    }
    return {
      action: raw.action,
      resourceType: raw.resourceType,
      actorId: idOrUndefined(raw.actorId),
      actorRole: stringOrUndefined(raw.actorRole),
      resourceId: stringOrUndefined(raw.resourceId),
      details: recordOrUndefined(raw.details),
      ipAddress: stringOrUndefined(raw.ipAddress),
      userAgent: stringOrUndefined(raw.userAgent),
      createdAt: raw.createdAt === undefined ? undefined : dateOrUndefined(raw.createdAt),
    }
  })
}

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

class AuditLogBatcher extends InsertBatcher<AuditEventRecord> {
  constructor(private readonly auditDb: Database) {
    super({ flushIntervalMs: 500, flushThreshold: 50 }, 'audit.batcher', () => auditDb)
  }

  protected insertBatch(db: Database, events: AuditEventRecord[]): void {
    insertAuditLogRows(db, events.map(toRow))
  }

  protected async onInsertFailed(events: AuditEventRecord[], _error: unknown): Promise<FlushResult> {
    return insertPerRow(this.auditDb, events)
  }
}

async function insertPerRow(db: Database, events: AuditEventRecord[]): Promise<FlushResult> {
  const failedEvents: AuditEventRecord[] = []
  let successCount = 0

  for (const e of events) {
    try {
      insertAuditLogRows(db, [toRow(e)])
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

const auditLogBatcherToken = registerBatcher('AuditLogBatcher', (handle) => new AuditLogBatcher(databaseOf(handle)), {
  replayDeadLetter: () => replayDeadLetterAuditLog(),
})

export function pushAuditEvent(event: AuditEventInput): void {
  requireBatcher(auditLogBatcherToken).push(event)
}

export function flushAuditLog(): Promise<FlushResult> {
  const batcher = getBatcher(auditLogBatcherToken)
  if (!batcher) {
    return Promise.resolve({ committed: 0, deadLettered: 0 })
  }
  return batcher.flush()
}

export async function replayDeadLetterAuditLog(path?: string): Promise<{ replayed: number; failed: number }> {
  const batcher = requireBatcher(auditLogBatcherToken)
  return replayDeadLetter(path ?? deadLetterPath(), deserializeFromDeadLetter, (events) => batcher.ingest(events), log)
}

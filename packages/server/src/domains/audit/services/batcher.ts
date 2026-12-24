import type { Database } from '@kobato/db/sqlite/database'
import type { NewAuditLog } from '@kobato/db/sqlite/types'

import { idFromString } from '@kobato/api/floor/utils/id'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { databaseOf } from '@kobato/db/sqlite/database'
import { insertAuditLogRows } from '@kobato/db/sqlite/operations/system/audit-log'

import type { AuditEventInput, AuditEventRecord } from '../types'

import { AUDIT_DEAD_LETTER_PATH } from '../../../infra/data-paths'
import { getBatcher, registerBatcher, requireBatcher } from '../../../infra/db/batcher-registry'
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

const BATCHER_NAME = 'AuditLogBatcher'

function deadLetterPath(): string {
  return AUDIT_DEAD_LETTER_PATH
}

function deserializeFromDeadLetter(line: string): AuditEventRecord | null {
  return deserializeDeadLetterJsonLine(line, (raw) => {
    if (typeof raw.action !== 'string' || typeof raw.resourceType !== 'string') {
      return null
    }
    const record: AuditEventRecord = {
      action: raw.action,
      resourceType: raw.resourceType,
    }
    if (typeof raw.actorId === 'number' || typeof raw.actorId === 'string' || raw.actorId === null) {
      record.actorId = raw.actorId
    }
    if (typeof raw.actorRole === 'string' || raw.actorRole === null) {
      record.actorRole = raw.actorRole
    }
    if (typeof raw.resourceId === 'string' || raw.resourceId === null) {
      record.resourceId = raw.resourceId
    }
    if (isRecord(raw.details)) {
      record.details = raw.details
    }
    if (typeof raw.ipAddress === 'string' || raw.ipAddress === null) {
      record.ipAddress = raw.ipAddress
    }
    if (typeof raw.userAgent === 'string' || raw.userAgent === null) {
      record.userAgent = raw.userAgent
    }
    if (raw.createdAt !== undefined) {
      const createdAt =
        typeof raw.createdAt === 'number' || typeof raw.createdAt === 'string' ? new Date(raw.createdAt) : null
      if (createdAt === null || Number.isNaN(createdAt.getTime())) {
        return null
      }
      record.createdAt = createdAt
    }
    return record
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

registerBatcher(BATCHER_NAME, (handle) => new AuditLogBatcher(databaseOf(handle)), {
  replayDeadLetter: () => replayDeadLetterAuditLog(),
})

export function pushAuditEvent(event: AuditEventInput): void {
  requireBatcher<AuditLogBatcher>(BATCHER_NAME).push(event)
}

export function flushAuditLog(): Promise<FlushResult> {
  const batcher = getBatcher<AuditLogBatcher>(BATCHER_NAME)
  if (!batcher) {
    return Promise.resolve({ committed: 0, deadLettered: 0 })
  }
  return batcher.flush()
}

export async function replayDeadLetterAuditLog(path?: string): Promise<{ replayed: number; failed: number }> {
  const batcher = requireBatcher<AuditLogBatcher>(BATCHER_NAME)
  return replayDeadLetter(path ?? deadLetterPath(), deserializeFromDeadLetter, (events) => batcher.ingest(events), log)
}

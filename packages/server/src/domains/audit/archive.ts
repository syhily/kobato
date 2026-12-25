import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { ArchiveResult, CleanupResult } from '@kobato/server/domains/audit/types'
import type { AppRuntime } from '@kobato/server/infra/runtime'

import {
  deleteAuditLogsByIds,
  listAuditArchiveDaysBefore,
  listAuditLogPageForArchive,
  purgeAuditLogsBefore,
} from '@kobato/db/sqlite/operations/system/audit-log'
import { recordAuditEvent } from '@kobato/server/domains/audit/service'
import { toJsonSafe } from '@kobato/server/infra/json'
import { getLogger } from '@kobato/server/infra/logger'
import { createGzip } from 'node:zlib'

const log = getLogger('audit.archive')

const S3_ARCHIVE_PREFIX = 'audit-log/archive/'
const ARCHIVE_PAGE_SIZE = 5000

function s3ArchiveAvailable(runtime: AppRuntime): boolean {
  try {
    return runtime.storage.backendFor('s3').isAvailable()
  } catch {
    return false
  }
}

export async function archiveExpiredAuditLogs(
  db: Database,
  settings: BlogSettingsBundle | null,
  runtime: AppRuntime,
): Promise<ArchiveResult> {
  const dbRetentionDays = settings?.limits?.auditLogDbRetentionDays ?? 30

  const now = new Date()
  const cutoff = new Date(now)
  cutoff.setDate(cutoff.getDate() - dbRetentionDays)
  cutoff.setHours(0, 0, 0, 0)

  log.info('Starting audit log archive', { cutoff: cutoff.toISOString(), dbRetentionDays })

  if (!s3ArchiveAvailable(runtime)) {
    log.warn('S3 storage unavailable; purging expired audit logs without archiving')

    const deleted = await purgeAuditLogsBefore(db, cutoff)
    log.info('Purge-only mode completed', { deletedRows: deleted })
    return { archivedDays: 0, archivedRows: 0, deletedRows: deleted }
  }

  const dayRows = await listAuditArchiveDaysBefore(db, cutoff)

  if (dayRows.length === 0) {
    log.info('No audit logs to archive')
    return { archivedDays: 0, archivedRows: 0, deletedRows: 0 }
  }

  let archivedDays = 0
  let archivedRows = 0
  let deletedRows = 0

  for (const { day } of dayRows) {
    const dayStart = new Date(`${day}T00:00:00.000Z`)
    const dayEnd = new Date(dayStart)
    dayEnd.setDate(dayEnd.getDate() + 1)

    try {
      const archived = await archiveDay(db, day, dayStart, dayEnd, runtime)
      archivedDays++
      archivedRows += archived
      deletedRows += archived
      log.info('Archived audit log day', { day, rows: archived })
    } catch (err) {
      log.error('Failed to archive audit log day', {
        day,
        err: err instanceof Error ? err.message : String(err),
      })
      continue
    }
  }

  log.info('Audit log archive completed', { archivedDays, archivedRows, deletedRows })
  return { archivedDays, archivedRows, deletedRows }
}

async function archiveDay(
  db: Database,
  day: string,
  dayStart: Date,
  dayEnd: Date,
  runtime: AppRuntime,
): Promise<number> {
  const key = `${S3_ARCHIVE_PREFIX}${day}.jsonl.gz`

  const gzip = createGzip()
  const chunks: Buffer[] = []

  const gzipDone = new Promise<void>((resolve, reject) => {
    gzip.on('data', (chunk: Buffer) => chunks.push(chunk))
    gzip.on('end', () => resolve())
    gzip.on('error', reject)
  })

  let totalRows = 0
  let cursorId: number | undefined
  const archivedIds: number[] = []

  for (;;) {
    const rows = await listAuditLogPageForArchive(db, {
      dayStart,
      dayEnd,
      afterId: cursorId,
      limit: ARCHIVE_PAGE_SIZE,
    })

    if (rows.length === 0) {
      break
    }

    const lines = rows.map((row) =>
      JSON.stringify(
        toJsonSafe({
          id: row.id,
          action: row.action,
          actorId: row.actorId,
          actorRole: row.actorRole,
          resourceType: row.resourceType,
          resourceId: row.resourceId,
          details: row.details,
          ipAddress: row.ipAddress,
          userAgent: row.userAgent,
          createdAt: row.createdAt,
        }),
      ),
    )

    gzip.write(lines.join('\n') + '\n')

    for (const row of rows) {
      archivedIds.push(row.id)
    }
    totalRows += rows.length
    if (rows.length < ARCHIVE_PAGE_SIZE) {
      break
    }

    cursorId = rows[rows.length - 1].id
  }

  gzip.end()
  await gzipDone

  const buffer = Buffer.concat(chunks)

  if (totalRows === 0 || buffer.length === 0) {
    log.info('Skipping empty archive upload', { day, totalRows })
    return 0
  }

  await runtime.storage
    .backendFor('s3')
    .put({ key, body: buffer, contentType: 'application/gzip', visibility: 'private' })

  return deleteAuditLogsByIds(db, archivedIds)
}

export async function cleanupExpiredArchives(
  settings: BlogSettingsBundle | null,
  runtime: AppRuntime,
): Promise<CleanupResult> {
  const archiveRetentionDays = settings?.limits?.auditLogArchiveRetentionDays ?? 180

  if (!s3ArchiveAvailable(runtime)) {
    log.info('S3 storage unavailable; skipping expired archive cleanup')
    return { deletedFiles: 0 }
  }

  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - archiveRetentionDays)

  log.info('Starting S3 archive cleanup', { cutoff: cutoff.toISOString(), archiveRetentionDays })

  const backend = runtime.storage.backendFor('s3')
  const objects = await backend.list(S3_ARCHIVE_PREFIX)
  const toDelete = objects.filter((o) => o.lastModified !== undefined && o.lastModified < cutoff).map((o) => o.key)

  if (toDelete.length === 0) {
    log.info('No expired S3 archives to clean up')
    return { deletedFiles: 0 }
  }

  await backend.deleteMany(toDelete)

  log.info('S3 archive cleanup completed', { deletedFiles: toDelete.length })
  return { deletedFiles: toDelete.length }
}

export async function runArchiveJob(
  db: Database,
  settings: BlogSettingsBundle | null,
  runtime: AppRuntime,
): Promise<void> {
  try {
    const archiveResult = await archiveExpiredAuditLogs(db, settings, runtime)
    const cleanupResult = await cleanupExpiredArchives(settings, runtime)

    recordAuditEvent({
      action: 'audit_archive_run',
      resourceType: 'audit_log',
      actorId: null,
      actorRole: null,
      details: {
        archivedDays: archiveResult.archivedDays,
        archivedRows: archiveResult.archivedRows,
        deletedRows: archiveResult.deletedRows,
        s3DeletedFiles: cleanupResult.deletedFiles,
      },
    })
  } catch (error) {
    log.error('Archive job failed', {
      error: error instanceof Error ? error.message : String(error),
    })
    recordAuditEvent({
      action: 'audit_archive_run_failed',
      resourceType: 'audit_log',
      actorId: null,
      actorRole: null,
      details: {
        error: error instanceof Error ? error.message : String(error),
      },
    })
  }
}

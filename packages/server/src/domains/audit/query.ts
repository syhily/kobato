import type {
  AuditLogActorDto,
  AuditLogExportInput,
  AuditLogListInput,
  AuditLogListOutput,
} from '@kobato/api/contracts/admin/audit'
import type { Database } from '@kobato/db/sqlite/database'

import { hasMoreAfterOffset } from '@kobato/api/floor/catalog/listing'
import { idFromString } from '@kobato/api/floor/utils/id'
import {
  countAuditLogs,
  fetchAuditLogActorMap,
  fetchAuditLogActors,
  listAuditLogs,
  type AuditLogFilter,
} from '@kobato/db/sqlite/operations/system/audit-log'
import { buildAuditLogCsv } from '@kobato/server/domains/audit/export-csv'
import { highlightAuditLogDetails } from '@kobato/server/domains/audit/highlight'
import { toAuditLogItemDto } from '@kobato/server/domains/audit/projection'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

const EXPORT_MAX_ROWS = 10_000

function parseDate(dateStr: string | undefined): Date | undefined {
  if (!dateStr) {
    return undefined
  }
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) {
    return undefined
  }
  return d
}

function clampDateToRetention(date: Date | undefined, retentionDays: number): Date | undefined {
  if (!date) {
    return undefined
  }
  const oldest = new Date()
  oldest.setDate(oldest.getDate() - retentionDays)
  oldest.setHours(0, 0, 0, 0)
  return date < oldest ? oldest : date
}

function toAuditLogFilter(input: Omit<AuditLogListInput, 'offset' | 'limit'>, retentionDays: number): AuditLogFilter {
  const filter: AuditLogFilter = {}
  if (input.action) {
    filter.action = input.action
  }
  if (input.resourceType) {
    filter.resourceType = input.resourceType
  }
  if (input.actorId) {
    filter.actorId = idFromString(input.actorId)
  }
  if (input.ip) {
    filter.ip = input.ip
  }
  const dateFrom = clampDateToRetention(parseDate(input.dateFrom), retentionDays)
  if (dateFrom) {
    filter.createdAfter = dateFrom
  }
  const dateTo = parseDate(input.dateTo)
  if (dateTo) {
    const endOfDay = new Date(dateTo)
    endOfDay.setDate(endOfDay.getDate() + 1)
    filter.createdBeforeExclusive = endOfDay
  }
  return filter
}

function assertValidActorId(actorId: string | undefined): void {
  if (!actorId) {
    return
  }
  try {
    idFromString(actorId)
  } catch {
    throw new DomainError('BAD_REQUEST', descriptorFor('audit.error.invalidActorId'))
  }
}

export async function listAuditLogPage(
  db: Database,
  input: AuditLogListInput,
  settings: import('@kobato/api/floor/settings/types').BlogSettingsBundle | null,
): Promise<AuditLogListOutput> {
  assertValidActorId(input.actorId)

  const filters = toAuditLogFilter(input, settings?.limits?.auditLogDbRetentionDays ?? 30)
  const total = await countAuditLogs(db, filters)
  const rows = await listAuditLogs(db, filters, input.offset, input.limit)
  const actorMap = await fetchAuditLogActorMap(db, rows)

  const items = rows.map((row) =>
    toAuditLogItemDto(row, row.actorId ? (actorMap.get(String(row.actorId)) ?? null) : null),
  )

  await Promise.all(
    items.map(async (item) => {
      item.detailsHtml = await highlightAuditLogDetails(item.details)
    }),
  )

  return {
    items,
    total,
    hasMore: hasMoreAfterOffset(input.offset, items.length, total),
  }
}

export async function exportAuditLogCsv(
  db: Database,
  input: AuditLogExportInput,
  settings: import('@kobato/api/floor/settings/types').BlogSettingsBundle | null,
): Promise<string> {
  assertValidActorId(input.actorId)

  const filters = toAuditLogFilter(input, settings?.limits?.auditLogDbRetentionDays ?? 30)
  const total = await countAuditLogs(db, filters)

  if (total > EXPORT_MAX_ROWS) {
    throw new DomainError('BAD_REQUEST', descriptorFor('audit.error.exportTooLarge', { max: EXPORT_MAX_ROWS }))
  }

  const rows = await listAuditLogs(db, filters, 0, EXPORT_MAX_ROWS)
  const actorMap = await fetchAuditLogActorMap(db, rows)

  return buildAuditLogCsv(rows, actorMap, { includeFullIp: input.includeFullIp })
}

export async function listAuditLogActors(db: Database): Promise<AuditLogActorDto[]> {
  const users = await fetchAuditLogActors(db)

  return users.map((u) => ({
    actorId: String(u.id),
    actorName: u.name,
    email: u.email,
  }))
}

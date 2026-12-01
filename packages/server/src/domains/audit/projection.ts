import type { auditLog } from '@kobato/db/sqlite/schema/config'
import type { z } from 'zod'

import { auditLogItemDto } from '@kobato/api/contracts/admin/audit'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { maskIp, maskUserAgent, stripL3Markers } from '@kobato/server/domains/audit/privacy'
import { getBlogSettingsBundleSync } from '@kobato/server/floor/settings/snapshot'

export function parseDate(dateStr: string | undefined): Date | undefined {
  if (!dateStr) {
    return undefined
  }
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) {
    return undefined
  }
  return d
}

export function clampDateToRetention(date: Date | undefined): Date | undefined {
  if (!date) {
    return undefined
  }
  const bundle = getBlogSettingsBundleSync()
  const retentionDays = bundle?.limits?.auditLogDbRetentionDays ?? 30
  const oldest = new Date()
  oldest.setDate(oldest.getDate() - retentionDays)
  oldest.setHours(0, 0, 0, 0)
  return date < oldest ? oldest : date
}

export function toAuditLogItemDto(
  row: typeof auditLog.$inferSelect,
  actorName: string | null,
): z.infer<typeof auditLogItemDto> {
  return {
    id: String(row.id),
    action: row.action,
    actorId: row.actorId ? String(row.actorId) : null,
    actorName,
    actorRole: row.actorRole ?? null,
    resourceType: row.resourceType,
    resourceId: row.resourceId ?? null,
    details: row.details
      ? (() => {
          const v = stripL3Markers(row.details)
          return isRecord(v) ? v : null
        })()
      : null,
    detailsHtml: null,
    ipAddressMasked: row.ipAddress ? maskIp(row.ipAddress) : null,
    userAgentMasked: row.userAgent ? maskUserAgent(row.userAgent) : null,
    createdAt: row.createdAt.toISOString(),
  }
}

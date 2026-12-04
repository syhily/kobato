import type { auditLog } from '@kobato/db/sqlite/schema/config'
import type { z } from 'zod'

import { auditLogItemDto } from '@kobato/api/contracts/admin/audit'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { maskIp, maskUserAgent, stripL3Markers } from '@kobato/server/domains/audit/privacy'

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

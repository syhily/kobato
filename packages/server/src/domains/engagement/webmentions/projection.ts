import type { AdminWebmentionOutboxWire, AdminWebmentionWire } from '@kobato/api/contracts/admin/webmentions'
import type { PublicWebmentionWire } from '@kobato/api/contracts/public/webmentions'
import type { WebmentionOutboxRow, WebmentionRow } from '@kobato/db/sqlite/types'

function baseWebmentionFields(row: WebmentionRow): PublicWebmentionWire {
  return {
    id: row.id.toString(),
    sourceUrl: row.sourceUrl,
    type: row.type,
    authorName: row.authorName,
    title: row.title,
    summary: row.summary,
    createdAt: row.createdAt.toISOString(),
  }
}

export function asAdminWebmentionWire(row: WebmentionRow): AdminWebmentionWire {
  return {
    ...baseWebmentionFields(row),
    targetUrl: row.targetUrl,
    targetType: row.targetType,
    status: row.status,
    verificationStatus: row.verificationStatus,
    lastVerifiedAt: row.lastVerifiedAt === null ? null : row.lastVerifiedAt.toISOString(),
    lastError: row.lastError,
    verifyFailStreak: row.verifyFailStreak,
  }
}

export function asAdminWebmentionOutboxWire(row: WebmentionOutboxRow): AdminWebmentionOutboxWire {
  return {
    id: row.id.toString(),
    sourceUrl: row.sourceUrl,
    targetUrl: row.targetUrl,
    endpoint: row.endpoint,
    status: row.status,
    attempts: row.attempts,
    nextRetryAt: row.nextRetryAt === null ? null : row.nextRetryAt.toISOString(),
    lastError: row.lastError,
    sentAt: row.sentAt === null ? null : row.sentAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  }
}

export function asPublicWebmentionWire(row: WebmentionRow): PublicWebmentionWire {
  return baseWebmentionFields(row)
}

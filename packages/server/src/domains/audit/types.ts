import type { AuditAction } from '@kobato/api/contracts/admin/audit'
import type { RequestFacts } from '@kobato/server/infra/http/request-facts'

export interface AuditContext {
  viewer: { id: number | string; role?: string } | null
  clientAddress: string
  requestFacts: RequestFacts
}

export interface AuditEventInput {
  action: AuditAction
  actorId?: number | string | null
  actorRole?: string | null
  resourceType: string
  resourceId?: string | null
  details?: Record<string, unknown>
  ipAddress?: string | null
  userAgent?: string | null
  createdAt?: Date
}

export type AuditEventRecord = Omit<AuditEventInput, 'action'> & { action: string }

export interface BatcherOptions {
  flushIntervalMs: number
  flushThreshold: number
}

export interface ArchiveResult {
  archivedDays: number
  archivedRows: number
  deletedRows: number
}

export interface CleanupResult {
  deletedFiles: number
}

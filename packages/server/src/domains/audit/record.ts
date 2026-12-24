import type { AuditContext, AuditEventInput } from '@kobato/server/domains/audit/types'

import { pushAuditEvent } from '@kobato/server/domains/audit/batcher'
import { tagL3InDetails } from '@kobato/server/domains/audit/privacy'

export function recordAuditEvent(input: AuditEventInput): void {
  pushAuditEvent({
    ...input,
    details: tagL3InDetails(input.details),
  })
}

export function buildAuditContext(context: AuditContext) {
  return {
    actorId: context.viewer?.id,
    actorRole: context.viewer?.role ?? null,
    ipAddress: context.clientAddress,
    userAgent: context.requestFacts.userAgent,
  }
}

export function recordAuditEventFromContext(
  context: AuditContext,
  event: Omit<AuditEventInput, 'actorId' | 'actorRole' | 'ipAddress' | 'userAgent'>,
): void {
  const ctx = buildAuditContext(context)
  recordAuditEvent({
    ...event,
    actorId: ctx.actorId,
    actorRole: ctx.actorRole,
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
  })
}

import type { AuditContext, AuditEventInput } from '@kobato/server/domains/audit/types'

import { idFromString } from '@kobato/api/floor/utils/id'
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
    actorId: context.viewer === null ? undefined : idFromString(context.viewer.id),
    actorRole: context.viewer?.role ?? null,
    ipAddress: context.clientAddress,
    userAgent: context.requestFacts.userAgent,
  }
}

export function recordAuditEventFromContext(
  context: AuditContext,
  event: Omit<AuditEventInput, 'actorId' | 'actorRole' | 'ipAddress' | 'userAgent'>,
): void {
  recordAuditEvent({
    ...event,
    ...buildAuditContext(context),
  })
}

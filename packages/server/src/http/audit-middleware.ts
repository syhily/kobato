import type { HandlerContext } from '@kobato/server/http/request-context'

import { getProcedureAuditEvaluator } from '@kobato/api/rpc/audit-meta'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { os } from '@orpc/server'

const base = os.$context<HandlerContext>()

export const auditEventMiddleware = base.middleware(async ({ context, procedure, next }, input) => {
  const evaluate = getProcedureAuditEvaluator(procedure)
  if (evaluate === undefined) {
    return next({})
  }
  const result = await next({})
  const resolved = evaluate(input, result.output)
  if (resolved !== null) {
    recordAuditEventFromContext(context, {
      action: resolved.action,
      resourceType: resolved.resourceType,
      ...(resolved.resourceId === undefined ? {} : { resourceId: resolved.resourceId }),
      ...(resolved.details === undefined ? {} : { details: resolved.details }),
    })
  }
  return result
})

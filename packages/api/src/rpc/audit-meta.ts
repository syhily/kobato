import type { AuditAction } from '@kobato/api/contracts/admin/audit'
import type z from 'zod'

import { defineMeta, type Meta } from '@orpc/contract'

export interface ResolvedProcedureAudit {
  readonly action: AuditAction
  readonly resourceType: string
  readonly resourceId?: string
  readonly details?: Record<string, unknown>
}

export interface AuditEventEvaluator {
  (input: unknown, output: unknown): ResolvedProcedureAudit | null
}

export interface TypedAuditSpec<TInput, TOutput> {
  readonly resourceType: string
  readonly action: AuditAction | ((input: TInput, output: TOutput) => AuditAction | null)
  readonly resourceId?: (input: TInput, output: TOutput) => string | null | undefined
  readonly details?: (input: TInput, output: TOutput) => Record<string, unknown> | undefined
}

const [auditMetaPlugin, readAuditMeta] = defineMeta(
  'kobatoAudit',
  (incoming: AuditEventEvaluator, _current) => incoming,
)

export function auditMeta<SIn extends z.ZodType, SOut extends z.ZodType>(
  inputSchema: SIn,
  outputSchema: SOut,
  spec: TypedAuditSpec<z.output<SIn>, z.output<SOut>>,
): ReturnType<typeof auditMetaPlugin> {
  const evaluate: AuditEventEvaluator = (input, output) => {
    const parsedInput = inputSchema.safeParse(input)
    const parsedOutput = outputSchema.safeParse(output)
    if (!parsedInput.success || !parsedOutput.success) {
      return null
    }
    const actionValue =
      typeof spec.action === 'function' ? spec.action(parsedInput.data, parsedOutput.data) : spec.action
    if (actionValue === null) {
      return null
    }
    const resourceId = spec.resourceId?.(parsedInput.data, parsedOutput.data)
    const details = spec.details?.(parsedInput.data, parsedOutput.data)
    return {
      action: actionValue,
      resourceType: spec.resourceType,
      ...(resourceId !== undefined && resourceId !== null ? { resourceId } : {}),
      ...(details === undefined ? {} : { details }),
    }
  }
  return auditMetaPlugin(evaluate)
}

export function getProcedureAuditEvaluator(procedure: { '~orpc': { meta: Meta } }): AuditEventEvaluator | undefined {
  return readAuditMeta(procedure)
}

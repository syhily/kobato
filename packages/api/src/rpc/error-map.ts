import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { COMMON_ERROR_STATUSES } from '@orpc/client'
import { z } from 'zod'

const errorDescriptorSchema = z.looseObject({
  messageKey: z.string(),
})

const errorIssueSchema = z.looseObject({
  message: z.string(),
})

export const apiErrorDataSchema = z
  .looseObject({
    descriptor: errorDescriptorSchema.optional(),
    issues: z.array(errorIssueSchema).optional(),
  })
  .optional()

export type CommonErrorCode = keyof typeof COMMON_ERROR_STATUSES

const COMMON_CODES: CommonErrorCode[] = unsafeCast(Object.keys(COMMON_ERROR_STATUSES))

type KobatoProcedureErrorMap = { [K in CommonErrorCode]: { data: typeof apiErrorDataSchema } }

export const KOBATO_PROCEDURE_ERRORS: KobatoProcedureErrorMap = unsafeCast<KobatoProcedureErrorMap>(
  Object.fromEntries(COMMON_CODES.map((code) => [code, { data: apiErrorDataSchema }])),
)

export type KobatoProcedureErrors = KobatoProcedureErrorMap

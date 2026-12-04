import z from 'zod'

export const observabilityRuntimePhaseSchema = z.enum(['disabled', 'unverified', 'invalid', 'running', 'failed'])

export const observabilityProvisionStepSchema = z.enum(['created', 'exists'])

const errorMessageParamsSchema = z.record(z.string(), z.union([z.string().trim(), z.number(), z.boolean(), z.null()]))

export const observabilityErrorDescriptorSchema = z.strictObject({
  messageKey: z.string().trim(),
  params: errorMessageParamsSchema.optional(),
  fallbackMessage: z.string().trim(),
})

export const observabilityProvisionSummarySchema = z.strictObject({
  organization: observabilityProvisionStepSchema,
  rumToken: observabilityProvisionStepSchema,
  pipeline: z.literal('installed'),
  dashboards: z.int().nonnegative(),
  provisionedFingerprint: z.string().trim().min(1),
})

export const observabilityProvisionOutcomeSchema = z.discriminatedUnion('status', [
  observabilityProvisionSummarySchema.extend({ status: z.literal('succeeded') }).strict(),
  z.strictObject({ status: z.literal('failed'), descriptor: observabilityErrorDescriptorSchema }),
])

export const observabilityTestConnectionInputSchema = z.strictObject({})

export const observabilityTestConnectionOutputSchema = z.strictObject({
  ok: z.literal(true),
  version: z.string().trim().nullable(),
  organization: observabilityProvisionStepSchema,
  provision: observabilityProvisionOutcomeSchema,
})

export const observabilityProvisionInputSchema = z.strictObject({})

export const observabilityProvisionOutputSchema = observabilityProvisionSummarySchema

export const observabilityStatusInputSchema = z.strictObject({})

export const observabilityExportErrorSchema = z.strictObject({
  signal: z.enum(['traces', 'metrics', 'logs']),
  error: z.string().trim(),
  at: z.number(),
})

export const observabilityStatusOutputSchema = z.strictObject({
  runtime: z.strictObject({
    phase: observabilityRuntimePhaseSchema,
    lastError: z.string().trim().nullable(),
    lastExportError: observabilityExportErrorSchema.nullable(),
  }),
  verified: z.boolean(),
  provisioned: z.boolean(),
  provisionedCurrent: z.boolean(),
  version: z.string().trim().nullable(),
})

export type ObservabilityProvisionSummary = z.output<typeof observabilityProvisionSummarySchema>
export type ObservabilityProvisionOutcome = z.output<typeof observabilityProvisionOutcomeSchema>
export type ObservabilityTestConnectionOutput = z.output<typeof observabilityTestConnectionOutputSchema>
export type ObservabilityProvisionOutput = z.output<typeof observabilityProvisionOutputSchema>
export type ObservabilityStatusOutput = z.output<typeof observabilityStatusOutputSchema>

import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const RUM_INTAKE_PATH = '/api/rum/intake'

export const publicRumStatusInputSchema = z.strictObject({})
export type PublicRumStatusInput = z.output<typeof publicRumStatusInputSchema>

export const publicRumStatusOutputSchema = z.strictObject({ enabled: z.boolean() })
export type PublicRumStatusOutput = z.output<typeof publicRumStatusOutputSchema>

export const rumIntakeInputSchema = z.object({
  track: z.string().trim(),
  query: z.string().trim(),
  body: z.string().trim(),
  contentType: z.string().trim().nullable(),
})
export type RumIntakeInput = z.output<typeof rumIntakeInputSchema>

export const rumIntakeAcceptedSchema = z.object({ kind: z.literal('accepted') })

export const rumIntakeErrorSchema = z.object({
  kind: z.literal('error'),
  status: z.union([z.literal(404), z.literal(413), z.literal(414), z.literal(429), z.literal(502)]),
  message: verbatimStringSchema,
  retryAfterSeconds: z.int().optional(),
})

export const rumIntakeOutputSchema = z.union([rumIntakeAcceptedSchema, rumIntakeErrorSchema])
export type RumIntakeOutput = z.output<typeof rumIntakeOutputSchema>

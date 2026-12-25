import { nullableErrorMessageDescriptorSchema } from '@kobato/api/contracts/primitives'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const adminRenderMathInput = z.object({
  tex: z.string().trim().max(10_000),
  display: z.boolean().optional(),
})

export const adminRenderMathOutputDto = z.object({
  mathml: verbatimStringSchema,
  error: nullableErrorMessageDescriptorSchema,
})

export const adminRenderBatchInput = z.object({ offset: z.number().optional(), batchSize: z.number().optional() })

export const adminRenderReindexOutputDto = z.object({
  processed: z.number(),
  failed: z.number(),
  total: z.number(),
  nextOffset: z.number().nullable(),
})

export const adminRenderReprojectOutputDto = z.object({
  processed: z.number(),
  failed: z.number(),
  rewritten: z.number(),
  total: z.number(),
  nextOffset: z.number().nullable(),
})

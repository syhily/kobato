import z from 'zod'

import { verbatimStringSchema } from '../../floor/utils/verbatim-string-schema'
import { nullableErrorMessageDescriptorSchema } from '../primitives'

export const adminRenderMathInput = z.object({
  tex: z.string().trim().max(10_000),
  display: z.boolean().optional(),
})
export type AdminRenderMathInput = z.output<typeof adminRenderMathInput>

export const adminRenderMathOutputDto = z.object({
  mathml: verbatimStringSchema,
  error: nullableErrorMessageDescriptorSchema,
})
export type AdminRenderMathOutput = z.output<typeof adminRenderMathOutputDto>

export const adminRenderBatchInput = z.object({ offset: z.number().optional(), batchSize: z.number().optional() })
export type AdminRenderBatchInput = z.output<typeof adminRenderBatchInput>

export const adminRenderReindexOutputDto = z.object({
  processed: z.number(),
  failed: z.number(),
  total: z.number(),
  nextOffset: z.number().nullable(),
})
export type AdminRenderReindexOutput = z.output<typeof adminRenderReindexOutputDto>

export const adminRenderReprojectOutputDto = z.object({
  processed: z.number(),
  failed: z.number(),
  rewritten: z.number(),
  total: z.number(),
  nextOffset: z.number().nullable(),
})
export type AdminRenderReprojectOutput = z.output<typeof adminRenderReprojectOutputDto>

import { mediaResourceOutputSchema } from '@kobato/api/contracts/primitives'
import z from 'zod'

export const embeddedFontInputSchema = z.object({
  path: z.string().trim().min(1).max(2000),
  ifNoneMatch: z.string().trim().optional(),
  range: z.string().trim().optional(),
  search: z.string().trim().max(2000).optional(),
})
export type EmbeddedFontInput = z.input<typeof embeddedFontInputSchema>

export const embeddedFontOutputSchema = mediaResourceOutputSchema
export type EmbeddedFontOutput = z.output<typeof embeddedFontOutputSchema>

import { resourceOutputSchema } from '@kobato/api/contracts/primitives'
import z from 'zod'

export const sitemapInputSchema = z.object({
  ifNoneMatch: z.string().trim().optional(),
})
export type SitemapInput = z.output<typeof sitemapInputSchema>

export const sitemapOutputSchema = resourceOutputSchema
export type SitemapOutput = z.output<typeof sitemapOutputSchema>

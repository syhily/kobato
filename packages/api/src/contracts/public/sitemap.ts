import z from 'zod'

import { resourceOutputSchema } from '../primitives'

export const sitemapInputSchema = z.object({
  ifNoneMatch: z.string().trim().optional(),
})
export type SitemapInput = z.output<typeof sitemapInputSchema>

export const sitemapOutputSchema = resourceOutputSchema
export type SitemapOutput = z.output<typeof sitemapOutputSchema>

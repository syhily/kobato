import { resourceOutputSchema } from '@kobato/api/contracts/primitives'
import z from 'zod'

export const feedScopeInputSchema = z.object({
  category: z.string().trim().optional(),
  tag: z.string().trim().optional(),
  ifNoneMatch: z.string().trim().optional(),
})
export type FeedScopeInput = z.output<typeof feedScopeInputSchema>

export const feedOutputSchema = resourceOutputSchema
export type FeedOutput = z.output<typeof feedOutputSchema>

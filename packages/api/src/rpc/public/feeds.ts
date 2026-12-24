import { feedOutputSchema, feedScopeInputSchema } from '@kobato/api/contracts/public/feeds'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const feedsContract = {
  rss: defineQuery({ publicRead: true }).input(feedScopeInputSchema).output(feedOutputSchema),
  atom: defineQuery({ publicRead: true }).input(feedScopeInputSchema).output(feedOutputSchema),
}

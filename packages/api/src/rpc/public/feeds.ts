import { feedOutputSchema, feedScopeInputSchema } from '@kobato/api/contracts/public/feeds'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const feedsContract = {
  rss: defineQuery({ access: 'public', publicRead: true }).input(feedScopeInputSchema).output(feedOutputSchema),
  atom: defineQuery({ access: 'public', publicRead: true }).input(feedScopeInputSchema).output(feedOutputSchema),
}

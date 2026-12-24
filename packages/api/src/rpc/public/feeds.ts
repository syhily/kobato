import { feedOutputSchema, feedScopeInputSchema } from '../../contracts/public/feeds'
import { defineQuery } from '../define-procedure'

export const feedsContract = {
  rss: defineQuery({ publicRead: true }).input(feedScopeInputSchema).output(feedOutputSchema),
  atom: defineQuery({ publicRead: true }).input(feedScopeInputSchema).output(feedOutputSchema),
}

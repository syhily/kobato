import { feedOutputSchema, feedScopeInputSchema } from '../../contracts/public/feeds'
import { defineProcedure } from '../define-procedure'

export const feedsContract = {
  rss: defineProcedure({ method: 'GET', path: '/feeds/rss' }, { publicRead: true })
    .input(feedScopeInputSchema)
    .output(feedOutputSchema),
  atom: defineProcedure({ method: 'GET', path: '/feeds/atom' }, { publicRead: true })
    .input(feedScopeInputSchema)
    .output(feedOutputSchema),
}

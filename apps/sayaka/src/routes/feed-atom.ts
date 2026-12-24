import { getSayakaContext } from '@/server/request-context'
import { ifNoneMatchOf, resourceResponse } from '@/server/unwrap'

import type { Route } from './+types/feed-atom'

export async function loader({ request, context }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return resourceResponse(ctx.client.public.feeds.atom({ ifNoneMatch: ifNoneMatchOf(request) }))
}

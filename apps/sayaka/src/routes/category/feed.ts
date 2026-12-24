import { getSayakaContext } from '@/server/request-context'
import { ifNoneMatchOf, resourceResponse } from '@/server/unwrap'

import type { Route } from './+types/feed'

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return resourceResponse(
    ctx.client.public.feeds.rss({
      category: params.slug,
      ifNoneMatch: ifNoneMatchOf(request),
    }),
  )
}

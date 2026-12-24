import { ifNoneMatchOf } from '@/server/content-response'
import { getSayakaContext } from '@/server/request-context'
import { resourceResponse } from '@/server/resource-response'

import type { Route } from './+types/feed-atom'

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return resourceResponse(
    ctx.client.public.feeds.atom({
      category: params.slug,
      ifNoneMatch: ifNoneMatchOf(request),
    }),
  )
}

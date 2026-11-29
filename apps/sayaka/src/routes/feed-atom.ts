import { getSayakaContext } from '@/server/request-context'
import { sinkUnhandledRejection, unwrapResource } from '@/server/unwrap'

import type { Route } from './+types/feed-atom'

export async function loader({ request, context }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return unwrapResource(
    sinkUnhandledRejection(
      ctx.client.public.feeds.atom({ ifNoneMatch: request.headers.get('if-none-match') ?? undefined }),
    ),
  )
}

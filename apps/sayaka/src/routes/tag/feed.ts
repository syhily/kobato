import { getSayakaContext } from '@/server/request-context'
import { sinkUnhandledRejection, unwrapResource } from '@/server/unwrap'

import type { Route } from './+types/feed'

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return unwrapResource(
    sinkUnhandledRejection(
      ctx.client.public.feeds.rss({
        tag: params.slug,
        ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
      }),
    ),
  )
}

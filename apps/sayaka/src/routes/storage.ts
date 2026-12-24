import { getSayakaContext } from '@/server/request-context'
import { ifNoneMatchOf, mediaStreamResponse } from '@/server/unwrap'

import type { Route } from './+types/storage'

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url)
  const ctx = getSayakaContext({ context })
  return mediaStreamResponse(
    ctx,
    'public.storage.object',
    ctx.client.public.storage.object({
      path: url.pathname,
      ifNoneMatch: ifNoneMatchOf(request),
      range: request.headers.get('range') ?? undefined,
      accept: request.headers.get('accept') ?? undefined,
      search: url.search,
    }),
  )
}

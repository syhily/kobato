import { getSayakaContext } from '@/server/request-context'
import { ifNoneMatchOf, mediaStreamResponse } from '@/server/unwrap'

import type { Route } from './+types/fonts-embedded'

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url)
  const ctx = getSayakaContext({ context })
  return mediaStreamResponse(
    ctx,
    'public.fonts.embedded',
    ctx.client.public.fonts.embedded({
      path: url.pathname,
      ifNoneMatch: ifNoneMatchOf(request),
      range: request.headers.get('range') ?? undefined,
      search: url.search,
    }),
  )
}

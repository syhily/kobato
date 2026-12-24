import { ifNoneMatchOf } from '@/server/content-response'
import { getSayakaContext } from '@/server/request-context'
import { resourceResponse } from '@/server/resource-response'

import type { Route } from './+types/branding-asset'

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url)
  const ctx = getSayakaContext({ context })
  return resourceResponse(
    ctx.client.public.branding.asset({
      path: url.pathname,
      original: url.searchParams.has('original'),
      ifNoneMatch: ifNoneMatchOf(request),
    }),
    'binary',
  )
}

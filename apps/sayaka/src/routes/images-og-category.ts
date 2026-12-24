import { pngStem } from '@/server/png-route'
import { getSayakaContext } from '@/server/request-context'
import { ifNoneMatchOf, resourceResponse } from '@/server/unwrap'

import type { Route } from './+types/images-og-category'

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const stem = pngStem(params)
  const ctx = getSayakaContext({ context })
  return resourceResponse(
    ctx.client.public.images.og({
      slug: stem,
      category: true,
      ifNoneMatch: ifNoneMatchOf(request),
    }),
    'binary',
  )
}

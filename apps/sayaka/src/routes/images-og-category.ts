import { pngStem } from '@/server/png-route'
import { getSayakaContext } from '@/server/request-context'
import { sinkUnhandledRejection, unwrapResource } from '@/server/unwrap'

import type { Route } from './+types/images-og-category'

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const stem = pngStem(params)
  const ctx = getSayakaContext({ context })
  return unwrapResource(
    sinkUnhandledRejection(
      ctx.client.public.images.og({
        slug: stem,
        category: true,
        ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
      }),
    ),
    { profile: 'binary' },
  )
}

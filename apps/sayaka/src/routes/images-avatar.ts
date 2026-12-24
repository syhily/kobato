import { pngStem } from '@/server/png-route'
import { getSayakaContext } from '@/server/request-context'
import { sinkUnhandledRejection, unwrapResource } from '@/server/unwrap'

import type { Route } from './+types/images-avatar'

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const stem = pngStem(params)
  const ctx = getSayakaContext({ context })
  return unwrapResource(
    sinkUnhandledRejection(
      ctx.client.public.avatar.image({
        hash: stem,
        size: new URL(request.url).searchParams.get('s') ?? undefined,
        ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
      }),
    ),
    { profile: 'binary' },
  )
}

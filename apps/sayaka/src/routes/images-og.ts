import { getSayakaContext } from '@/server/request-context'
import { sinkUnhandledRejection, unwrapResource, notFound } from '@/server/unwrap'

import type { Route } from './+types/images-og'

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const filename = params.filename
  if (filename === undefined || !filename.endsWith('.png')) {
    notFound()
  }
  const ctx = getSayakaContext({ context })
  return unwrapResource(
    sinkUnhandledRejection(
      ctx.client.public.images.og({
        slug: filename.slice(0, -'.png'.length),
        ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
      }),
    ),
    { profile: 'binary' },
  )
}

import { getSayakaContext } from '@/server/request-context'
import { sinkUnhandledRejection, unwrapResource } from '@/server/unwrap'

import type { Route } from './+types/storage'

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url)
  const ctx = getSayakaContext({ context })
  return unwrapResource(
    sinkUnhandledRejection(
      ctx.client.public.storage.object({
        path: url.pathname,
        ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
        range: request.headers.get('range') ?? undefined,
        accept: request.headers.get('accept') ?? undefined,
        search: url.search,
      }),
    ),
    { profile: 'media', takeStream: () => ctx.takeResourceStream('public.storage.object') ?? null },
  )
}

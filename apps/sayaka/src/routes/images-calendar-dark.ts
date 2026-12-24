import { calendarPngParams } from '@/server/png-route'
import { getSayakaContext } from '@/server/request-context'
import { sinkUnhandledRejection, unwrapResource } from '@/server/unwrap'

import type { Route } from './+types/images-calendar-dark'

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const { year, time } = calendarPngParams(params)
  const ctx = getSayakaContext({ context })
  return unwrapResource(
    sinkUnhandledRejection(
      ctx.client.public.images.calendar({
        year,
        time,
        theme: 'dark',
        ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
      }),
    ),
    { profile: 'binary' },
  )
}

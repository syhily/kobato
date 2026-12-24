import { ifNoneMatchOf } from '@/server/content-response'
import { calendarPngParams } from '@/server/png-route'
import { getSayakaContext } from '@/server/request-context'
import { resourceResponse } from '@/server/resource-response'

import type { Route } from './+types/images-calendar-dark'

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const { year, time } = calendarPngParams(params)
  const ctx = getSayakaContext({ context })
  return resourceResponse(
    ctx.client.public.images.calendar({
      year,
      time,
      theme: 'dark',
      ifNoneMatch: ifNoneMatchOf(request),
    }),
    'binary',
  )
}

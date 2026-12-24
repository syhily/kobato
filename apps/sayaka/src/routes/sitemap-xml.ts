import { ifNoneMatchOf } from '@/server/content-response'
import { getSayakaContext } from '@/server/request-context'
import { resourceResponse } from '@/server/resource-response'

import type { Route } from './+types/sitemap-xml'

export async function loader({ request, context }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return resourceResponse(ctx.client.public.sitemap.xml({ ifNoneMatch: ifNoneMatchOf(request) }))
}

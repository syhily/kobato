import { getSayakaContext } from '@/server/request-context'
import { ifNoneMatchOf, resourceResponse } from '@/server/unwrap'

import type { Route } from './+types/sitemap-xml'

export async function loader({ request, context }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return resourceResponse(ctx.client.public.sitemap.xml({ ifNoneMatch: ifNoneMatchOf(request) }))
}

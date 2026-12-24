import { ifNoneMatchOf } from '@/server/content-response'
import { getSayakaContext } from '@/server/request-context'
import { manifestResponse } from '@/server/site-files'

import type { Route } from './+types/manifest-webmanifest'

export async function loader({ request, context }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  const boot = await ctx.bootstrap()
  return manifestResponse(boot.blogSettings, boot.i18n.locale, ifNoneMatchOf(request))
}

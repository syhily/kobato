import { getSayakaContext } from '@/server/request-context'
import { robotsTxtResponse } from '@/server/site-files'

import type { Route } from './+types/robots-txt'

export async function loader({ context }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  const boot = await ctx.bootstrap()
  return robotsTxtResponse(boot.blogSettings)
}

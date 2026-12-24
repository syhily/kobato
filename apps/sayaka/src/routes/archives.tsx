import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import { respondListing } from '@/server/content-response'
import { listingHeaders } from '@/server/headers'
import { getSayakaContext } from '@/server/request-context'
import { ArchivesBody } from '@/ui/post/ArchivesBody'

import type { Route } from './+types/archives'

export async function loader({ context }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return respondListing(ctx, (options) => ctx.client.public.content.archives({}, options))
}

export const headers = listingHeaders

export const meta = titleMeta('meta.title.public.archives')

export default function ArchivesRoute({ loaderData }: Route.ComponentProps) {
  return <ArchivesBody resolvedPosts={loaderData.resolvedPosts} listingNowIso={loaderData.listingNowIso} />
}

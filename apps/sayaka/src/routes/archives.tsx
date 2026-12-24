import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import { getSayakaContext } from '@/server/request-context'
import { listingHeaders } from '@/server/route-cache-headers'
import { ifNoneMatchOf, respondListingPayload } from '@/server/unwrap'
import { ArchivesBody } from '@/ui/post/ArchivesBody'

import type { Route } from './+types/archives'

export async function loader({ request, context }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return respondListingPayload(
    ctx,
    ctx.client.public.content.archives({
      ifNoneMatch: ifNoneMatchOf(request),
    }),
  )
}

export const headers = listingHeaders

export const meta = titleMeta('meta.title.public.archives')

export default function ArchivesRoute({ loaderData }: Route.ComponentProps) {
  return <ArchivesBody resolvedPosts={loaderData.resolvedPosts} listingNowIso={loaderData.listingNowIso} />
}

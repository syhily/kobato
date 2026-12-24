import { metaWithFallback } from '@kobato/api/floor/catalog/seo/meta'

import { respondListing } from '@/server/content-response'
import { listingHeaders } from '@/server/headers'
import { getSayakaContext } from '@/server/request-context'
import { PostListingBody } from '@/ui/post/PostListViews'

import type { Route } from './+types/list'

export async function loader({ context, params }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return respondListing(ctx, (options) =>
    ctx.client.public.content.search({ keyword: params.keyword, num: params.num }, options),
  )
}

export const headers = listingHeaders

export function meta({ loaderData, matches }: Route.MetaArgs) {
  return metaWithFallback({ loaderData, matches })
}

export default function SearchListRoute({ loaderData }: Route.ComponentProps) {
  return (
    <PostListingBody
      title={loaderData.title ?? ''}
      resolvedPosts={loaderData.resolvedPosts}
      pageNum={loaderData.pageNum}
      totalPage={loaderData.totalPage}
      rootPath={loaderData.rootPath}
      pagination="auto"
      listingNowIso={loaderData.listingNowIso}
    />
  )
}

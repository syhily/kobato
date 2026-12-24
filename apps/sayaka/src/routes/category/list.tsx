import { metaWithFallback } from '@kobato/api/floor/catalog/seo/meta'

import { getSayakaContext } from '@/server/request-context'
import { listingHeaders } from '@/server/route-cache-headers'
import { respondListing } from '@/server/unwrap'
import { PostListingBody } from '@/ui/post/PostListViews'

import type { Route } from './+types/list'

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return respondListing(
    ctx,
    ctx.client.public.content.posts.list({
      scope: { type: 'category', slug: params.slug },
      num: params.num,
      ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
    }),
  )
}

export const headers = listingHeaders

export function meta({ loaderData, matches }: Route.MetaArgs) {
  return metaWithFallback({ loaderData, matches })
}

export default function CategoryListRoute({ loaderData }: Route.ComponentProps) {
  return (
    <PostListingBody
      title={loaderData.title ?? ''}
      description={loaderData.description}
      resolvedPosts={loaderData.resolvedPosts}
      pageNum={loaderData.pageNum}
      totalPage={loaderData.totalPage}
      rootPath={loaderData.rootPath}
      listingNowIso={loaderData.listingNowIso}
    />
  )
}

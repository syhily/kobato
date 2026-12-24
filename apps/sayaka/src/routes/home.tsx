import { metaWithFallback } from '@kobato/api/floor/catalog/seo/meta'

import { isRootChromeData } from '@/routes/layout'
import { getSayakaContext } from '@/server/request-context'
import { listingHeaders } from '@/server/route-cache-headers'
import { ifNoneMatchOf, respondListing } from '@/server/unwrap'
import { HomeLayoutBody } from '@/ui/post/PostListViews'

import type { Route } from './+types/home'

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return respondListing(
    ctx,
    ctx.client.public.content.home({
      num: params.num,
      ifNoneMatch: ifNoneMatchOf(request),
    }),
  )
}

export const headers = listingHeaders

export function meta({ loaderData, matches }: Route.MetaArgs) {
  return metaWithFallback({ loaderData, matches })
}

export default function HomeRoute({ loaderData, matches }: Route.ComponentProps) {
  const { pageNum, totalPage, resolvedPosts, extra } = loaderData
  const rawRootData: unknown = matches[0]?.loaderData
  const rootData = isRootChromeData(rawRootData) ? rawRootData : undefined
  return (
    <HomeLayoutBody
      resolvedPosts={resolvedPosts}
      pageNum={pageNum}
      totalPage={totalPage}
      categoryLinks={extra.categoryLinks}
      featurePosts={extra.featurePosts}
      sidebar={extra.sidebar}
      listingNowIso={loaderData.listingNowIso}
      currentUser={rootData?.currentUser ?? null}
    />
  )
}

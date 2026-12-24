import { bundleFromMatches, i18nFromMatches, routeMeta, seoForPage } from '@kobato/api/floor/catalog/seo/meta'
import { Suspense } from 'react'
import { Await, data } from 'react-router'

import type { RouteHandle } from '@/root'

import { getSayakaContext } from '@/server/request-context'
import { detailHeaders } from '@/server/route-cache-headers'
import { ifNoneMatchOf, loadDetailWithExtras } from '@/server/unwrap'
import { FriendApplyForm } from '@/ui/friends/FriendApplyForm'
import { Friends } from '@/ui/friends/Friends'
import { PageDetailBody } from '@/ui/post/PageDetailBody'
import { WebmentionList } from '@/ui/webmentions/WebmentionList'

import type { Route } from './+types/detail'

export const handle: RouteHandle = { footer: false, postFonts: true }
export const headers = detailHeaders

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  const wantsDraftPreview = new URL(request.url).searchParams.get('draft') === 'true'

  const { result, extras, headers } = await loadDetailWithExtras(
    ctx,
    ctx.client.public.content.pages.bySlug({
      slug: params.slug,
      draft: wantsDraftPreview,
      ifNoneMatch: ifNoneMatchOf(request),
    }),
  )

  return data(
    {
      page: result.payload.page,
      bodyHtml: result.payload.bodyHtml,
      friends: result.payload.friends,
      showFriends: result.payload.showFriends,
      draftMarker: result.payload.draftMarker,
      detail: { ...result.payload.critical, ...extras },
      eid: ctx.analyticsEventId,
    },
    { headers },
  )
}

export function meta({ loaderData, matches }: Route.MetaArgs) {
  const bundle = bundleFromMatches(matches)
  const i18n = i18nFromMatches(matches)
  if (!loaderData) {
    return routeMeta(undefined, bundle, i18n)
  }
  return routeMeta(seoForPage(loaderData.page), bundle, i18n)
}

export default function PageDetailRoute({ loaderData }: Route.ComponentProps) {
  const { page, bodyHtml, friends, showFriends, draftMarker, detail } = loaderData
  return (
    <PageDetailBody
      page={page}
      headings={page.headings}
      bodyHtml={bodyHtml}
      draftMarker={draftMarker}
      likes={detail.likes}
      commentKey={detail.commentKey}
      commentsPromise={detail.comments}
      webmentions={
        <Suspense fallback={null}>
          <Await resolve={detail.webmentions}>{(mentions) => <WebmentionList mentions={mentions} />}</Await>
        </Suspense>
      }
      currentUser={detail.currentUser}
      mode={detail.admin ? 'admin' : 'public'}
    >
      {showFriends && <Friends friends={friends} />}
      {showFriends && <FriendApplyForm />}
    </PageDetailBody>
  )
}

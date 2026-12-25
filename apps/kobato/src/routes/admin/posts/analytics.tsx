import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { idFromString } from '@kobato/api/floor/utils/id'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'

import { isOrpcErrorWithCode } from '@/lib/orpc-error'
import { queryClient } from '@/lib/query-client'
import { loadRootBootstrap, requireRoleFromBootstrap } from '@/lib/root-bootstrap'
import { notFound } from '@/lib/route-status'
import { PostAnalyticsHeader, PostAnalyticsView } from '@/ui/analytics/PostAnalyticsView'
import { useAnalyticsState } from '@/ui/analytics/use-analytics-state'

import type { Route } from './+types/analytics'

export async function clientLoader({ request, params }: Route.ClientLoaderArgs) {
  const boot = await loadRootBootstrap()
  requireRoleFromBootstrap(boot, 'author', { pathname: new URL(request.url).pathname })
  try {
    await queryClient.query(
      orpcQuery.admin.posts.analytics.queryOptions({
        input: { postId: idFromString(params.postId), search: new URL(request.url).searchParams.toString() },
      }),
    )
  } catch (error) {
    if (isOrpcErrorWithCode(error, 'NOT_FOUND')) {
      notFound()
    }
    throw error
  }
}

export const meta = titleMeta('meta.title.admin.postAnalytics')

export default function PostAnalyticsPage({ params }: Route.ComponentProps) {
  const [searchParams] = useSearchParams()
  const { data } = useQuery({
    ...orpcQuery.admin.posts.analytics.queryOptions({
      input: { postId: idFromString(params.postId ?? ''), search: searchParams.toString() },
    }),
    placeholderData: keepPreviousData,
  })
  const state = useAnalyticsState()

  if (data === undefined) {
    return null
  }
  const { post, counters, initialMetrics } = data
  return (
    <div className="flex flex-col gap-4">
      <PostAnalyticsHeader post={post} />
      <PostAnalyticsView post={post} state={state} counters={counters} initialMetrics={initialMetrics} />
    </div>
  )
}

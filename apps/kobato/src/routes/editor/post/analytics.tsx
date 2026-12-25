import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { idFromString } from '@kobato/api/floor/utils/id'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'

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
        input: { postId: idFromString(params.id), search: new URL(request.url).searchParams.toString() },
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

export default function EditorPostAnalyticsPage({ params }: Route.ComponentProps) {
  const { t } = useI18n()
  const [searchParams] = useSearchParams()
  const { data } = useQuery({
    ...orpcQuery.admin.posts.analytics.queryOptions({
      input: { postId: idFromString(params.id ?? ''), search: searchParams.toString() },
    }),
    placeholderData: keepPreviousData,
  })
  const state = useAnalyticsState()
  if (data === undefined) {
    return null
  }
  const { post, counters, initialMetrics } = data

  return (
    <div className="mx-auto max-w-5xl p-6">
      <div className="mb-4 flex items-center justify-between">
        <PostAnalyticsHeader post={post} />
        <Link
          to={`/editor/post/${post.id}`}
          className="inline-flex items-center gap-1 rounded-md border bg-background px-3 py-1.5 text-sm font-medium hover:bg-accent"
        >
          {t('admin.editor.analytics.back')}
        </Link>
      </div>

      <div className="mb-4 flex border-b">
        <Link
          to={`/editor/post/${post.id}`}
          className="px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          {t('admin.editor.analytics.edit')}
        </Link>
        <Link
          to={`/editor/post/${post.id}/analytics`}
          className="border-b-2 border-foreground px-4 py-2 text-sm font-medium text-foreground"
        >
          {t('admin.editor.analytics.analytics')}
        </Link>
      </div>

      <div className="flex flex-col gap-4">
        <PostAnalyticsView post={post} state={state} counters={counters} initialMetrics={initialMetrics} />
      </div>
    </div>
  )
}

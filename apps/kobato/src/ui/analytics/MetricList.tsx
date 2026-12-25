import type { MetricRow, MetricType } from '@kobato/api/contracts/admin/analytics'

import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Skeleton } from '@kobato/sdk/document/ui/skeleton'
import { useQuery } from '@tanstack/react-query'

import { useAnalyticsDashboardState } from '@/ui/analytics/analytics-state-context'
import { AnalyticsQueryState } from '@/ui/analytics/AnalyticsQueryState'
import { MetricDetailsDialog } from '@/ui/analytics/MetricDetailsDialog'
import { MetricRows } from '@/ui/analytics/MetricRows'
import { useAnalyticsQueryData } from '@/ui/analytics/use-analytics-query'
import { buildAnalyticsInput, type AnalyticsScope } from '@/ui/analytics/use-analytics-state'
import { skeletonKeys } from '@/ui/design/lib/skeleton-keys'

interface MetricListProps {
  type: MetricType
  title: string
  initial?: MetricRow[]
  className?: string
  scope?: AnalyticsScope
}

export function MetricList({ type, title, initial, className, scope }: MetricListProps) {
  const state = useAnalyticsDashboardState()
  const query = useQuery(
    orpcQuery.admin.analytics.metrics.queryOptions({
      input: { ...buildAnalyticsInput(state, { scope, limit: 500 }), type },
    }),
  )

  const { data: rows, hasLoaded, isError, refetching, isFetching, retry } = useAnalyticsQueryData(query, initial)
  const total = (rows ?? []).reduce((sum, row) => sum + row.visits, 0)

  return (
    <AnalyticsQueryState
      isError={isError}
      onRetry={retry}
      isLoading={!hasLoaded}
      isEmpty={rows !== null && rows.length === 0}
      skeleton={<MetricListSkeleton className={className} />}
      className={cn('min-h-40 flex-1 flex-col justify-center', className)}
    >
      <div
        className={cn('flex min-h-0 flex-1 flex-col transition-opacity motion-reduce:transition-none', className)}
        aria-busy={isFetching}
      >
        <div className={cn('min-h-0 flex-1 overflow-y-auto', refetching && 'opacity-60')}>
          <MetricRows rows={(rows ?? []).slice(0, 10)} total={total} type={type} onSelect={state.setFilter} />
        </div>
        <div className="shrink-0 border-t">
          <MetricDetailsDialog title={title} rows={rows ?? []} total={total} type={type} onSelect={state.setFilter} />
        </div>
      </div>
    </AnalyticsQueryState>
  )
}

function MetricListSkeleton({ className }: { className?: string }) {
  const { t } = useI18n()
  return (
    <div className={cn('flex flex-col', className)} role="status" aria-busy="true">
      <span className="sr-only">{t('common.state.loading')}</span>
      <div className="flex h-10 items-center justify-between px-4">
        <div className="h-4 w-24">
          <Skeleton className="size-full rounded-full" />
        </div>
        <div className="h-4 w-16">
          <Skeleton className="size-full rounded-full" />
        </div>
      </div>
      {skeletonKeys(7).map((key) => (
        <div key={key} className="flex flex-col gap-2 border-b px-4 py-2" aria-hidden>
          <div className="flex items-center justify-between gap-3">
            <div className="h-4 w-2/5">
              <Skeleton className="size-full" />
            </div>
            <div className="h-4 w-16 shrink-0">
              <Skeleton className="size-full" />
            </div>
          </div>
          <div className="h-2">
            <Skeleton className="size-full rounded-full" />
          </div>
        </div>
      ))}
    </div>
  )
}

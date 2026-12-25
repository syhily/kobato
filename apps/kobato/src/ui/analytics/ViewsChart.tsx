import type { TimeUnit } from '@kobato/api/floor/utils/date-range'

import { pickTimeUnit } from '@kobato/api/floor/utils/date-range'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Skeleton } from '@kobato/sdk/document/ui/skeleton'
import { useHydrated } from '@kobato/sdk/document/use-hydrated'
import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'

import { useAnalyticsDashboardState } from '@/ui/analytics/analytics-state-context'
import { AnalyticsQueryState } from '@/ui/analytics/AnalyticsQueryState'
import { useAnalyticsQueryData } from '@/ui/analytics/use-analytics-query'
import { buildAnalyticsInput, type AnalyticsScope } from '@/ui/analytics/use-analytics-state'

const LazyViewsChartInner = lazy(() =>
  import('@/ui/analytics/ViewsChartInner').then((module) => ({ default: module.ViewsChartInner })),
)

interface ViewsChartProps {
  className?: string
  scope?: AnalyticsScope
}

export function ViewsChart({ className, scope }: ViewsChartProps) {
  const state = useAnalyticsDashboardState()
  const unit: TimeUnit = pickTimeUnit(state.range)
  const query = useQuery(
    orpcQuery.admin.analytics.views.queryOptions({
      input: buildAnalyticsInput(state, { scope, unit }),
    }),
  )

  const { data, isError, refetching, retry } = useAnalyticsQueryData(query)
  const points = data?.points ?? null
  const ready = useHydrated()

  return (
    <AnalyticsQueryState
      isError={isError}
      onRetry={retry}
      isLoading={points === null}
      isEmpty={points !== null && points.length === 0}
      skeleton={<ViewsChartSkeleton className={className} />}
      className={cn('aspect-4/1 justify-center', className)}
    >
      {points !== null && ready ? (
        <div className={cn(refetching && 'opacity-60', 'transition-opacity motion-reduce:transition-none')}>
          <Suspense fallback={<ViewsChartSkeleton className={className} />}>
            <LazyViewsChartInner points={points} unit={unit} className={className} />
          </Suspense>
        </div>
      ) : (
        <ViewsChartSkeleton className={className} />
      )}
    </AnalyticsQueryState>
  )
}

function ViewsChartSkeleton({ className }: { className?: string }) {
  const { t } = useI18n()
  return (
    <div className={cn('relative aspect-4/1 w-full', className)} role="status" aria-busy="true">
      <span className="sr-only">{t('common.state.loading')}</span>
      <div aria-hidden="true" className="absolute inset-0">
        <div className="absolute inset-y-2 right-2 left-6 overflow-hidden border-b border-l border-border">
          <div className="absolute top-1/3 w-full border-t border-border/60" />
          <div className="absolute top-2/3 w-full border-t border-border/60" />
          <div className="absolute inset-x-2 bottom-1 h-3/4 opacity-70 clip-chart-fill">
            <Skeleton className="size-full rounded-sm" />
          </div>
        </div>
        <div className="absolute right-2 bottom-0 left-6 flex justify-between">
          <div className="h-1.5 w-8">
            <Skeleton className="size-full rounded-sm" />
          </div>
          <div className="h-1.5 w-8">
            <Skeleton className="size-full rounded-sm" />
          </div>
          <div className="h-1.5 w-8">
            <Skeleton className="size-full rounded-sm" />
          </div>
          <div className="h-1.5 w-8">
            <Skeleton className="size-full rounded-sm" />
          </div>
        </div>
      </div>
    </div>
  )
}

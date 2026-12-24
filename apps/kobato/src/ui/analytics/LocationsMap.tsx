import type { MetricRow } from '@kobato/api/contracts/admin/analytics'

import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@kobato/sdk/document/ui/card'
import { Skeleton } from '@kobato/sdk/document/ui/skeleton'
import { useHydrated } from '@kobato/sdk/document/use-hydrated'
import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'

import { useAnalyticsDashboardState } from '@/ui/analytics/analytics-state-context'
import { AnalyticsQueryState } from '@/ui/analytics/AnalyticsQueryState'
import { useAnalyticsQueryData } from '@/ui/analytics/use-analytics-query'
import { buildAnalyticsInput, type AnalyticsScope } from '@/ui/analytics/use-analytics-state'

const LazyLocationsMapInner = lazy(() =>
  import('@/ui/analytics/LocationsMapInner').then((module) => ({
    default: module.LocationsMapInner,
  })),
)

export interface LocationsMapProps {
  initial?: MetricRow[]
  scope?: AnalyticsScope
}

export function LocationsMap({ initial, scope }: LocationsMapProps) {
  const { t } = useI18n()
  const state = useAnalyticsDashboardState()
  const query = useQuery(
    orpcQuery.admin.analytics.metrics.queryOptions({
      input: { ...buildAnalyticsInput(state, { scope, limit: 500 }), type: 'country' as const },
    }),
  )

  const { data: rows, isError, refetching, isFetching, retry } = useAnalyticsQueryData(query, initial)
  const ready = useHydrated()

  return (
    <Card gap="sm" height="panel">
      <CardHeader>
        <CardTitle size="sm">{t('admin.analytics.locations.title')}</CardTitle>
        <CardAction>
          <a
            href="https://db-ip.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            IP Geolocation by DB-IP
          </a>
        </CardAction>
      </CardHeader>
      <CardContent layout="canvas" aria-busy={isFetching}>
        <AnalyticsQueryState
          isError={isError}
          onRetry={retry}
          isLoading={rows === null || !ready}
          isEmpty={rows !== null && rows.length === 0}
          skeleton={<LocationsMapSkeleton />}
          className="absolute inset-0 flex-col justify-center"
        >
          <div className={cn('absolute inset-0', refetching && 'opacity-60')}>
            <Suspense fallback={<LocationsMapSkeleton />}>
              <LazyLocationsMapInner rows={rows ?? []} />
            </Suspense>
          </div>
        </AnalyticsQueryState>
      </CardContent>
    </Card>
  )
}

function LocationsMapSkeleton() {
  const { t } = useI18n()
  return (
    <div className="absolute inset-0 overflow-hidden" role="status" aria-busy="true">
      <span className="sr-only">{t('common.state.loading')}</span>
      <Skeleton aria-hidden fill radius="none" />
    </div>
  )
}

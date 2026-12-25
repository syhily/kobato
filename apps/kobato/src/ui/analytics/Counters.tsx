import type { CountersDto } from '@kobato/api/contracts/admin/analytics'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Card, CardContent, CardHeader, CardTitle } from '@kobato/sdk/document/ui/card'
import { Skeleton } from '@kobato/sdk/document/ui/skeleton'
import NumberFlow from '@number-flow/react'
import { useQuery } from '@tanstack/react-query'
import { FlameIcon, MousePointerClickIcon, UsersIcon } from 'lucide-react'

import { useAnalyticsDashboardState } from '@/ui/analytics/analytics-state-context'
import { AnalyticsQueryState } from '@/ui/analytics/AnalyticsQueryState'
import { useAnalyticsQueryData } from '@/ui/analytics/use-analytics-query'
import { buildAnalyticsInput, type AnalyticsScope } from '@/ui/analytics/use-analytics-state'

const CARDS: { key: keyof CountersDto; labelId: UiMessageId; icon: typeof MousePointerClickIcon }[] = [
  { key: 'visits', labelId: 'admin.analytics.metric.visits', icon: MousePointerClickIcon },
  { key: 'visitors', labelId: 'admin.analytics.metric.visitors', icon: UsersIcon },
  { key: 'referers', labelId: 'admin.analytics.metric.referers', icon: FlameIcon },
]

interface CountersProps {
  initial?: CountersDto | null
  className?: string
  scope?: AnalyticsScope
}

export function Counters({ initial, className, scope }: CountersProps) {
  const { t } = useI18n()
  const state = useAnalyticsDashboardState()
  const query = useQuery(
    orpcQuery.admin.analytics.counters.queryOptions({
      input: buildAnalyticsInput(state, { scope }),
    }),
  )

  const { data, hasLoaded, isError, refetching, isFetching, retry } = useAnalyticsQueryData(query, initial)

  return (
    <AnalyticsQueryState
      isError={isError}
      onRetry={retry}
      isLoading={false}
      isEmpty={false}
      skeleton={null}
      className={cn('rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3', className)}
    >
      <div className={cn('grid grid-cols-1 gap-4 sm:grid-cols-3', className)} aria-busy={isFetching}>
        {CARDS.map((card) => {
          const Icon = card.icon
          return (
            <Card className="gap-2 py-4" key={card.key}>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-sm font-medium">{t(card.labelId)}</CardTitle>
                <Icon aria-hidden className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="relative min-h-8">
                  {data && (
                    <NumberFlow
                      className={cn(
                        'block text-2xl font-bold tabular-nums transition-opacity motion-reduce:transition-none',
                        refetching && 'opacity-60',
                      )}
                      value={data[card.key]}
                      format={{ notation: 'standard' }}
                    />
                  )}
                  {!hasLoaded && (
                    <div className="absolute inset-y-0 left-0 h-8 w-20" aria-hidden>
                      <Skeleton className="size-full" />
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </AnalyticsQueryState>
  )
}

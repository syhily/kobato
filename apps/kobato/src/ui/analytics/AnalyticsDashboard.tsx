import type { CountersDto, MetricRow, MetricType } from '@kobato/api/contracts/admin/analytics'

import { METRIC_GROUPS } from '@kobato/api/contracts/admin/analytics'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Card } from '@kobato/sdk/document/ui/card'
import { Switch } from '@kobato/sdk/document/ui/switch'

import { AnalyticsStateProvider } from '@/ui/analytics/analytics-state-context'
import { Counters } from '@/ui/analytics/Counters'
import { DateRangePicker } from '@/ui/analytics/DateRangePicker'
import { ExportButton } from '@/ui/analytics/ExportButton'
import { FiltersBar } from '@/ui/analytics/Filters'
import { LocationsMap } from '@/ui/analytics/LocationsMap'
import { MetricsGroup } from '@/ui/analytics/MetricsGroup'
import { TrendTabs } from '@/ui/analytics/TrendTabs'
import { type AnalyticsScope, type AnalyticsState } from '@/ui/analytics/use-analytics-state'

export interface AnalyticsDashboardData {
  counters: CountersDto
  initialMetrics: Partial<Record<MetricType, MetricRow[]>>
}

export interface AnalyticsDashboardProps {
  data: AnalyticsDashboardData
  state: AnalyticsState
  scope?: AnalyticsScope
}

export function AnalyticsDashboard({ data, state, scope }: AnalyticsDashboardProps) {
  const { t } = useI18n()
  return (
    <AnalyticsStateProvider state={state}>
      <Card padding="compact">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <DateRangePicker
              preset={state.preset}
              range={state.range}
              onSelect={state.setPreset}
              onSelectRange={state.setRange}
            />
            <div className="ml-auto flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-start">
              <div className="flex items-center gap-2">
                <Switch
                  id="analytics-include-unknown"
                  checked={state.includeUnknown}
                  onCheckedChange={(checked) => state.setIncludeUnknown(checked === true)}
                />
                <label htmlFor="analytics-include-unknown" className="cursor-pointer text-xs text-muted-foreground">
                  {t('admin.analytics.includeUnknown')}
                </label>
              </div>
              <ExportButton state={state} scope={scope} />
            </div>
          </div>
          <FiltersBar filters={state.filters} onClear={state.clearFilter} onClearAll={state.clearAllFilters} />
        </div>
      </Card>

      <Counters initial={data.counters} scope={scope} />

      <TrendTabs scope={scope} />

      <section
        aria-label={t('admin.analytics.breakdownAria')}
        className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-6"
      >
        <div className="lg:col-span-8">
          <LocationsMap initial={data.initialMetrics.country} scope={scope} />
        </div>
        {METRIC_GROUPS.map((group) => (
          <div key={group} className={group === 'location' ? 'lg:col-span-4' : 'lg:col-span-6'}>
            <MetricsGroup group={group} initial={data.initialMetrics} scope={scope} />
          </div>
        ))}
      </section>
    </AnalyticsStateProvider>
  )
}

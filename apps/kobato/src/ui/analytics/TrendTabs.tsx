import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Card, CardContent } from '@kobato/sdk/document/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kobato/sdk/document/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kobato/sdk/document/ui/tabs'

import { useAnalyticsDashboardState } from '@/ui/analytics/analytics-state-context'
import { Heatmap } from '@/ui/analytics/Heatmap'
import { HEATMAP_METRIC_LABEL_IDS } from '@/ui/analytics/metric-labels'
import { type AnalyticsScope, type HeatmapMetric } from '@/ui/analytics/use-analytics-state'
import { ViewsChart } from '@/ui/analytics/ViewsChart'

const METRIC_OPTIONS: readonly HeatmapMetric[] = ['visits', 'visitors']

export interface TrendTabsProps {
  scope?: AnalyticsScope
}

export function TrendTabs({ scope }: TrendTabsProps) {
  const { t } = useI18n()
  const state = useAnalyticsDashboardState()

  return (
    <Card gap="sm">
      <CardContent layout="stack-md" padding="compact">
        <Tabs
          value={state.viewMode}
          onValueChange={(value: string) => {
            if (value === 'trend' || value === 'heatmap') {
              state.setViewMode(value)
            }
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <TabsList size="sm">
              <TabsTrigger value="trend">{t('admin.analytics.tabs.trend')}</TabsTrigger>
              <TabsTrigger value="heatmap">{t('admin.analytics.tabs.heatmap')}</TabsTrigger>
            </TabsList>
            {state.viewMode === 'heatmap' && (
              <Select
                items={METRIC_OPTIONS.map((value) => ({ value, label: t(HEATMAP_METRIC_LABEL_IDS[value]) }))}
                value={state.heatmapMetric}
                onValueChange={(value: string | null) => {
                  if (value === 'visits' || value === 'visitors') {
                    state.setHeatmapMetric(value)
                  }
                }}
              >
                <div className="w-30">
                  <SelectTrigger size="sm" full aria-label={t('admin.analytics.tabs.metricAria')}>
                    <SelectValue />
                  </SelectTrigger>
                </div>
                <SelectContent>
                  {METRIC_OPTIONS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {t(HEATMAP_METRIC_LABEL_IDS[value])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <TabsContent value="trend" spacing="sm">
            {state.viewMode === 'trend' && <ViewsChart scope={scope} />}
          </TabsContent>
          <TabsContent value="heatmap" spacing="sm">
            {state.viewMode === 'heatmap' && <Heatmap metric={state.heatmapMetric} scope={scope} />}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  )
}

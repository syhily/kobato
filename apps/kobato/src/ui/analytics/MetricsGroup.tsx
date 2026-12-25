import type { MetricGroup, MetricRow, MetricType } from '@kobato/api/contracts/admin/analytics'

import { METRIC_GROUP_TABS } from '@kobato/api/contracts/admin/analytics'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Card } from '@kobato/sdk/document/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kobato/sdk/document/ui/tabs'

import { METRIC_TYPE_LABEL_IDS } from '@/ui/analytics/metric-labels'
import { MetricList } from '@/ui/analytics/MetricList'
import { type AnalyticsScope } from '@/ui/analytics/use-analytics-state'

interface MetricsGroupProps {
  group: MetricGroup
  initial?: Partial<Record<MetricType, MetricRow[]>>
  scope?: AnalyticsScope
}

export function MetricsGroup({ group, initial, scope }: MetricsGroupProps) {
  const { t } = useI18n()
  const tabs = METRIC_GROUP_TABS[group]

  return (
    <Card className="gap-0 overflow-hidden py-0 lg:h-125">
      <Tabs className="min-h-0 flex-1 gap-0" defaultValue={tabs[0]}>
        <div className="max-w-full shrink-0 overflow-x-auto border-b p-2 text-xs">
          <TabsList className="h-8 min-w-max">
            {tabs.map((metricType) => (
              <TabsTrigger key={metricType} value={metricType} size="sm">
                {t(METRIC_TYPE_LABEL_IDS[metricType])}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {tabs.map((metricType) => (
          <TabsContent key={metricType} value={metricType} className="flex min-h-0 flex-col">
            <MetricList
              type={metricType}
              title={t(METRIC_TYPE_LABEL_IDS[metricType])}
              initial={initial?.[metricType]}
              scope={scope}
              className="flex-1"
            />
          </TabsContent>
        ))}
      </Tabs>
    </Card>
  )
}

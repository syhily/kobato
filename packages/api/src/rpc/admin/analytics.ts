import {
  adminAnalyticsEventsInputSchema,
  adminAnalyticsMentionsOutputSchema,
  adminAnalyticsOverviewOutputSchema,
  adminAnalyticsSearchInputSchema,
  analyticsExportOutputSchema,
  analyticsHeatmapOutputSchema,
  analyticsMetricsInputSchema,
  analyticsMetricsOutputSchema,
  analyticsQuerySchema,
  countersDto,
  realtimeEventDto,
  viewsDto,
} from '@kobato/api/contracts/admin/analytics'
import { defineQuery } from '@kobato/api/rpc/define-procedure'
import { asyncIteratorObject } from '@orpc/contract'
import z from 'zod'

export const analyticsContract = {
  counters: defineQuery({ access: 'admin' }).input(analyticsQuerySchema).output(countersDto),
  views: defineQuery({ access: 'admin' }).input(analyticsQuerySchema).output(viewsDto),
  heatmap: defineQuery({ access: 'admin' }).input(analyticsQuerySchema).output(analyticsHeatmapOutputSchema),
  metrics: defineQuery({ access: 'admin' }).input(analyticsMetricsInputSchema).output(analyticsMetricsOutputSchema),
  export: defineQuery({ access: 'admin' }).input(analyticsQuerySchema).output(analyticsExportOutputSchema),
  overview: defineQuery({ access: 'admin' })
    .input(adminAnalyticsSearchInputSchema)
    .output(adminAnalyticsOverviewOutputSchema),
  mentions: defineQuery({ access: 'admin' })
    .input(adminAnalyticsSearchInputSchema)
    .output(adminAnalyticsMentionsOutputSchema),
  events: defineQuery({ access: 'admin', telemetryExcluded: true })
    .input(adminAnalyticsEventsInputSchema)
    .output(asyncIteratorObject(z.array(realtimeEventDto))),
}

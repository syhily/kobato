import { asyncIteratorObject } from '@orpc/contract'
import z from 'zod'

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
} from '../../contracts/admin/analytics'
import { defineQuery } from '../define-procedure'

export const analyticsContract = {
  counters: defineQuery().input(analyticsQuerySchema).output(countersDto),
  views: defineQuery().input(analyticsQuerySchema).output(viewsDto),
  heatmap: defineQuery().input(analyticsQuerySchema).output(analyticsHeatmapOutputSchema),
  metrics: defineQuery().input(analyticsMetricsInputSchema).output(analyticsMetricsOutputSchema),
  export: defineQuery().input(analyticsQuerySchema).output(analyticsExportOutputSchema),
  overview: defineQuery().input(adminAnalyticsSearchInputSchema).output(adminAnalyticsOverviewOutputSchema),
  mentions: defineQuery().input(adminAnalyticsSearchInputSchema).output(adminAnalyticsMentionsOutputSchema),
  events: defineQuery({ telemetryExcluded: true })
    .input(adminAnalyticsEventsInputSchema)
    .output(asyncIteratorObject(z.array(realtimeEventDto))),
}

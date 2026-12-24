import { analyticsContract } from '@kobato/api/rpc/admin/analytics'
import { queryCounters as analyticsCounters } from '@kobato/db/duckdb/queries/counters'
import { queryHeatmap as analyticsHeatmap } from '@kobato/db/duckdb/queries/heatmap'
import { queryMetric as analyticsMetric } from '@kobato/db/duckdb/queries/metric'
import { queryViews as analyticsViews } from '@kobato/db/duckdb/queries/views'
import { getAnalyticsReader } from '@kobato/server/bootstrap/analytics-lifecycle'
import { queryExportCsv } from '@kobato/server/domains/analytics/services/export'
import { loadAnalyticsOverview } from '@kobato/server/domains/analytics/services/queries'
import { parseAnalyticsSearch, resolveAnalyticsQuery } from '@kobato/server/domains/analytics/services/query-input'
import { realtimeEventBatches } from '@kobato/server/domains/analytics/services/realtime'
import { realtimeConnectionKey } from '@kobato/server/domains/analytics/services/realtime-connections'
import { implementAdmin } from '@kobato/server/http/orpc-base'

const impl = implementAdmin(analyticsContract)

const counters = impl.counters.handler(({ input }) =>
  analyticsCounters(getAnalyticsReader(), resolveAnalyticsQuery(input)),
)

const views = impl.views.handler(({ input }) => analyticsViews(getAnalyticsReader(), resolveAnalyticsQuery(input)))

const heatmap = impl.heatmap.handler(({ input }) =>
  analyticsHeatmap(getAnalyticsReader(), resolveAnalyticsQuery(input)),
)

const metrics = impl.metrics.handler(({ input }) =>
  analyticsMetric(getAnalyticsReader(), resolveAnalyticsQuery(input), input.type, input.limit),
)

const exportCsv = impl.export.handler(({ input }) => queryExportCsv(getAnalyticsReader(), resolveAnalyticsQuery(input)))

const overview = impl.overview.handler(({ input }) =>
  loadAnalyticsOverview(getAnalyticsReader(), parseAnalyticsSearch(new URLSearchParams(input.search))),
)

const mentions = impl.mentions.handler(async ({ input }) => {
  const referers = await analyticsMetric(
    getAnalyticsReader(),
    parseAnalyticsSearch(new URLSearchParams(input.search)),
    'referer',
    50,
  )
  return { referers }
})

const events = impl.events.handler(({ input, context, signal }) => {
  const connectionKey = realtimeConnectionKey(context.session.id, context.clientAddress)
  return realtimeEventBatches(getAnalyticsReader, connectionKey, input.since, signal ?? context.request.signal)
})

export const analyticsRouter = impl.router({
  counters,
  views,
  heatmap,
  metrics,
  export: exportCsv,
  overview,
  mentions,
  events,
})

import type { AnalyticsState } from '@/ui/analytics/use-analytics-state'

export function makeAnalyticsState(overrides: Partial<AnalyticsState> = {}): AnalyticsState {
  return {
    preset: null,
    range: { startAt: 1000, endAt: 2000 },
    filters: {},
    viewMode: 'trend',
    heatmapMetric: 'visits',
    includeUnknown: false,
    setPreset: () => undefined,
    setRange: () => undefined,
    setFilter: () => undefined,
    clearFilter: () => undefined,
    clearAllFilters: () => undefined,
    setViewMode: () => undefined,
    setHeatmapMetric: () => undefined,
    setIncludeUnknown: () => undefined,
    ...overrides,
  }
}

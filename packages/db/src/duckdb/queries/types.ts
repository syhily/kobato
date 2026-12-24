import type { Filters } from '@kobato/api/contracts/admin/analytics'
import type { DateRange, PresetKey, TimeUnit } from '@kobato/api/floor/utils/date-range'

export type AnalyticsDimensionFilters = Filters
export interface AnalyticsRangeInput {
  preset?: PresetKey
  startAt?: number
  endAt?: number
}

export interface ResolvedAnalyticsQuery extends AnalyticsDimensionFilters, AnalyticsRangeInput {
  range: DateRange
  entityType?: 'post' | 'page'
  entityId?: number
  unit?: TimeUnit
  clientTimezone?: string
  limit?: number
  includeUnknown?: boolean
}

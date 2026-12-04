import type { DateRange, PresetKey } from '@kobato/api/floor/utils/date-range'
import type { Assert, Equals } from '@kobato/api/floor/utils/type-equals'

import { adminPostDto } from '@kobato/api/contracts/admin/posts'
import { optionalSafeBoolean } from '@kobato/api/contracts/primitives'
import { PRESET_KEYS, TIME_UNITS } from '@kobato/api/floor/utils/date-range'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const PRESET_KEY_VALUES = [...PRESET_KEYS] as [PresetKey, ...PresetKey[]]

export const METRIC_TYPES = [
  'country',
  'region',
  'city',
  'referer',
  'language',
  'timezone',
  'os',
  'browser',
  'browserType',
  'device',
  'deviceType',
  'screen',
  'viewport',
  'dpr',
  'touch',
  'colorScheme',
  'netEffectiveType',
  'path',
] as const

export type MetricType = (typeof METRIC_TYPES)[number]

export const METRIC_TYPE_VALUES = [...METRIC_TYPES] as [MetricType, ...MetricType[]]

export const METRIC_GROUPS = ['location', 'referer', 'time', 'device', 'browser'] as const
export type MetricGroup = (typeof METRIC_GROUPS)[number]

export const METRIC_GROUP_TABS: Record<MetricGroup, MetricType[]> = {
  location: ['country', 'region', 'city'],
  referer: ['referer', 'path'],
  time: ['language', 'timezone'],
  device: ['device', 'deviceType', 'screen', 'viewport', 'dpr', 'touch', 'colorScheme', 'netEffectiveType'],
  browser: ['os', 'browser', 'browserType'],
}

export type Filters = Partial<Record<MetricType, string>>

export function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) {
      return true
    }
  }
  return false
}

const dimensionFilter = z
  .string()
  .refine((value) => !hasControlChars(value), { error: 'Analytics filters must not contain control characters' })
  .trim()
  .max(1024)
  .optional()

export const analyticsQuerySchema = z.object({
  preset: z.enum(PRESET_KEY_VALUES).optional(),
  startAt: z.coerce.number().int().nonnegative().optional(),
  endAt: z.coerce.number().int().nonnegative().optional(),
  entityType: z.enum(['post', 'page']).optional(),
  entityId: z.coerce.number().int().positive().optional(),
  country: dimensionFilter,
  region: dimensionFilter,
  city: dimensionFilter,
  referer: dimensionFilter,
  language: dimensionFilter,
  timezone: dimensionFilter,
  os: dimensionFilter,
  browser: dimensionFilter,
  browserType: dimensionFilter,
  device: dimensionFilter,
  deviceType: dimensionFilter,
  screen: dimensionFilter,
  viewport: dimensionFilter,
  dpr: dimensionFilter,
  touch: dimensionFilter,
  colorScheme: dimensionFilter,
  netEffectiveType: dimensionFilter,
  path: dimensionFilter,
  unit: z.enum(TIME_UNITS).optional(),
  clientTimezone: z
    .string()
    .trim()
    .regex(/^[\w+-]+(?:\/[\w+-]+)*$/)
    .max(64)
    .default('Etc/UTC'),
  limit: z.coerce.number().int().min(1).max(500).default(500),
  includeUnknown: optionalSafeBoolean,
})

export type AnalyticsQuery = z.output<typeof analyticsQuerySchema>

export interface ResolvedAnalyticsQuery extends Partial<AnalyticsQuery> {
  range: DateRange
}

export const countersDto = z.object({
  visits: z.int().nonnegative(),
  visitors: z.int().nonnegative(),
  referers: z.int().nonnegative(),
})
export type CountersDto = z.output<typeof countersDto>

export const viewsPointDto = z.object({
  time: z.string().trim(),
  visits: z.int().nonnegative(),
  visitors: z.int().nonnegative(),
})
export type ViewsPoint = z.output<typeof viewsPointDto>

export const viewsDto = z.object({
  unit: z.enum(TIME_UNITS),
  clientTimezone: z.string().trim(),
  points: z.array(viewsPointDto),
})
export type ViewsDto = z.output<typeof viewsDto>

export const heatmapCellDto = z.object({
  weekday: z.int().min(1).max(7),
  hour: z.int().min(0).max(23),
  visits: z.int().nonnegative(),
  visitors: z.int().nonnegative(),
})
export type HeatmapCell = z.output<typeof heatmapCellDto>

export const metricRowDto = z.object({
  name: z.string().trim(),
  visits: z.int().nonnegative(),
  visitors: z.int().nonnegative(),
})
export type MetricRow = z.output<typeof metricRowDto>

export const initialMetricsSchema = z.partialRecord(z.enum(METRIC_TYPE_VALUES), z.array(metricRowDto))
export type InitialMetrics = z.output<typeof initialMetricsSchema>

type _InitialMetricsParity = Assert<Equals<InitialMetrics, Partial<Record<MetricType, MetricRow[]>>>>

export const analyticsMetricsInputSchema = analyticsQuerySchema.extend({
  type: z.enum(METRIC_TYPE_VALUES),
  limit: z.coerce.number().int().min(1).max(500).default(20),
})
export type AnalyticsMetricsInput = z.output<typeof analyticsMetricsInputSchema>

export const analyticsMetricsOutputSchema = z.array(metricRowDto)
export const analyticsHeatmapOutputSchema = z.array(heatmapCellDto)

export const analyticsExportOutputSchema = verbatimStringSchema

export const realtimeEventDto = z.object({
  ts: z.string().trim(),
  path: z.string().trim(),
  country: z.string().trim().nullable(),
  city: z.string().trim().nullable(),
  browser: z.string().trim().nullable(),
  os: z.string().trim().nullable(),
  deviceType: z.string().trim().nullable(),
  isBot: z.boolean(),
})
export type RealtimeEvent = z.output<typeof realtimeEventDto>

export const adminAnalyticsEventsInputSchema = z.strictObject({ since: z.string().trim().optional() })
export type AdminAnalyticsEventsInput = z.output<typeof adminAnalyticsEventsInputSchema>

export const adminAnalyticsSearchInputSchema = z.object({
  search: z.string().trim().max(16_384),
})
export type AdminAnalyticsSearchInput = z.output<typeof adminAnalyticsSearchInputSchema>

export const adminAnalyticsOverviewOutputSchema = z.object({
  counters: countersDto,
  initialMetrics: initialMetricsSchema,
})
export type AnalyticsOverviewData = z.output<typeof adminAnalyticsOverviewOutputSchema>

export const adminAnalyticsMentionsOutputSchema = z.object({
  referers: z.array(metricRowDto),
})

export const adminPostAnalyticsInputSchema = z.object({
  postId: z.int().positive(),
  search: z.string().trim().max(16_384),
})
export type AdminPostAnalyticsInput = z.output<typeof adminPostAnalyticsInputSchema>

export const adminPostAnalyticsOutputSchema = z.object({
  counters: countersDto,
  initialMetrics: initialMetricsSchema,
  post: adminPostDto,
})
export type AdminPostAnalyticsData = z.output<typeof adminPostAnalyticsOutputSchema>
export type AdminPostAnalyticsOutput = z.output<typeof adminPostAnalyticsOutputSchema>

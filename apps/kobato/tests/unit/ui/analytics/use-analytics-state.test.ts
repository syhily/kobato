// @vitest-environment jsdom
import type { DateRange } from '@kobato/api/floor/utils/date-range'

import { PRESET_KEYS, computeDateRange } from '@kobato/api/floor/utils/date-range'
import { renderHookInDataRouter } from '@tests/utils/data-router'
import { act } from 'react'
import { describe, expect, it } from 'vitest'

import { buildAnalyticsInput, useAnalyticsState } from '@/ui/analytics/use-analytics-state'

function hookInRouter(initialSearch = '') {
  const path = `/admin/analytics${initialSearch === '' ? '' : `?${initialSearch}`}`
  const h = renderHookInDataRouter(() => useAnalyticsState(), { initialPath: path })
  return {
    get state() {
      return h.result.current
    },
    router: h.router,
  }
}

describe('ui/admin/analytics/useAnalyticsState', () => {
  it('defaults to the last-7d preset, no filters, trend view and visits metric', () => {
    const { state } = hookInRouter()
    expect(state.preset).toBe('last-7d')
    expect(state.filters).toEqual({})
    expect(state.viewMode).toBe('trend')
    expect(state.heatmapMetric).toBe('visits')
  })

  it('computes a default range from the last-7d preset when no params are set', () => {
    const { range } = hookInRouter().state
    const expectedSpan = computeDateRange('last-7d')
    expect(range.endAt - range.startAt).toBe(expectedSpan.endAt - expectedSpan.startAt)
  })

  it('parses a recognised preset param and falls back to last-7d for unknown ones', () => {
    expect(hookInRouter('preset=today').state.preset).toBe('today')
    expect(hookInRouter('preset=bogus').state.preset).toBe('last-7d')
  })

  it('parses explicit startAt/endAt over the preset-derived range', () => {
    expect(hookInRouter('startAt=1000&endAt=2000').state.range).toEqual({ startAt: 1000, endAt: 2000 })
  })

  it('marks an explicit startAt/endAt pair as a custom range (null preset)', () => {
    expect(hookInRouter('startAt=1000&endAt=2000').state.preset).toBeNull()
    expect(hookInRouter('startAt=2000&endAt=1000').state.preset).toBe('last-7d')
  })

  it('falls back to the preset range when startAt/endAt are invalid', () => {
    const { range } = hookInRouter('startAt=2000&endAt=1000').state
    const expectedSpan = computeDateRange('last-7d')
    expect(range.endAt - range.startAt).toBe(expectedSpan.endAt - expectedSpan.startAt)
  })

  it('parses per-dimension filter params', () => {
    expect(hookInRouter('country=CN&browser=Chrome').state.filters).toEqual({ country: 'CN', browser: 'Chrome' })
  })

  it('ignores the removed legacy filters JSON blob', () => {
    expect(hookInRouter(`filters=${encodeURIComponent(JSON.stringify({ country: 'CN' }))}`).state.filters).toEqual({})
  })

  it('parses the view and metric params', () => {
    const state = hookInRouter('view=heatmap&metric=visitors').state
    expect(state.viewMode).toBe('heatmap')
    expect(state.heatmapMetric).toBe('visitors')
  })

  it('parses includeUnknown only for the literal true', () => {
    expect(hookInRouter().state.includeUnknown).toBe(false)
    expect(hookInRouter('includeUnknown=true').state.includeUnknown).toBe(true)
    expect(hookInRouter('includeUnknown=bogus').state.includeUnknown).toBe(false)
  })

  it('setIncludeUnknown writes the param and deletes it for the default', async () => {
    const on = hookInRouter()
    await act(async () => on.state.setIncludeUnknown(true))
    expect(new URLSearchParams(on.router.state.location.search).get('includeUnknown')).toBe('true')

    const off = hookInRouter('includeUnknown=true')
    await act(async () => off.state.setIncludeUnknown(false))
    expect(new URLSearchParams(off.router.state.location.search).get('includeUnknown')).toBeNull()
  })

  it('ignores unknown view/metric values', () => {
    const state = hookInRouter('view=bogus&metric=bogus').state
    expect(state.viewMode).toBe('trend')
    expect(state.heatmapMetric).toBe('visits')
  })

  it('setPreset writes the preset and clears the explicit range', async () => {
    const h = hookInRouter('startAt=1000&endAt=2000')
    await act(async () => h.state.setPreset('last-30d'))
    const next = new URLSearchParams(h.router.state.location.search)
    expect(next.get('preset')).toBe('last-30d')
    expect(next.get('startAt')).toBeNull()
    expect(next.get('endAt')).toBeNull()
  })

  it('setRange writes startAt/endAt and clears the preset', async () => {
    const h = hookInRouter('preset=today')
    const range: DateRange = { startAt: 5, endAt: 99 }
    await act(async () => h.state.setRange(range))
    const next = new URLSearchParams(h.router.state.location.search)
    expect(next.get('startAt')).toBe('5')
    expect(next.get('endAt')).toBe('99')
    expect(next.get('preset')).toBeNull()
  })

  it('setFilter writes the per-dimension param and drops the legacy blob', async () => {
    const h = hookInRouter(`filters=${encodeURIComponent(JSON.stringify({ country: 'CN' }))}`)
    await act(async () => h.state.setFilter('browser', 'Chrome'))
    const next = new URLSearchParams(h.router.state.location.search)
    expect(next.get('filters')).toBeNull()
    expect(next.get('browser')).toBe('Chrome')
  })

  it('clearFilter removes a single dimension param and keeps the rest', async () => {
    const h = hookInRouter('country=CN&browser=Chrome')
    await act(async () => h.state.clearFilter('country'))
    const next = new URLSearchParams(h.router.state.location.search)
    expect(next.get('country')).toBeNull()
    expect(next.get('browser')).toBe('Chrome')
  })

  it('clearAllFilters deletes every dimension param and the legacy blob', async () => {
    const h = hookInRouter('country=CN&filters=%7B%22os%22%3A%22iOS%22%7D&preset=today')
    await act(async () => h.state.clearAllFilters())
    const next = new URLSearchParams(h.router.state.location.search)
    expect(next.get('country')).toBeNull()
    expect(next.get('filters')).toBeNull()
    expect(next.get('preset')).toBe('today')
  })

  it('setViewMode writes heatmap and deletes the param for the trend default', async () => {
    const on = hookInRouter()
    await act(async () => on.state.setViewMode('heatmap'))
    expect(new URLSearchParams(on.router.state.location.search).get('view')).toBe('heatmap')

    const off = hookInRouter('view=heatmap')
    await act(async () => off.state.setViewMode('trend'))
    expect(new URLSearchParams(off.router.state.location.search).get('view')).toBeNull()
  })

  it('setHeatmapMetric writes visitors and deletes the param for the visits default', async () => {
    const on = hookInRouter()
    await act(async () => on.state.setHeatmapMetric('visitors'))
    expect(new URLSearchParams(on.router.state.location.search).get('metric')).toBe('visitors')

    const off = hookInRouter('metric=visitors')
    await act(async () => off.state.setHeatmapMetric('visits'))
    expect(new URLSearchParams(off.router.state.location.search).get('metric')).toBeNull()
  })

  it('exposes a stable surface across every PRESET_KEYS preset', () => {
    for (const preset of PRESET_KEYS) {
      expect(hookInRouter(`preset=${preset}`).state.preset).toBe(preset)
    }
  })
})

describe('ui/admin/analytics/buildAnalyticsInput', () => {
  const base = {
    preset: null,
    range: { startAt: 1000, endAt: 2000 },
    filters: { country: 'CN' } as const,
    includeUnknown: false,
  }

  it('expands the URL state into the per-dimension wire fields', () => {
    const input = buildAnalyticsInput(base)
    expect(input.country).toBe('CN')
    expect(input.startAt).toBe(1000)
    expect(input.endAt).toBe(2000)
    expect(input.preset).toBeUndefined()
    expect(typeof input.clientTimezone).toBe('string')
    expect(input.clientTimezone!.length).toBeGreaterThan(0)
  })

  it('omits includeUnknown unless the toggle is on', () => {
    expect(buildAnalyticsInput(base).includeUnknown).toBeUndefined()
    expect(buildAnalyticsInput({ ...base, includeUnknown: true }).includeUnknown).toBe(true)
  })

  it('sends the preset instead of the explicit range when a preset is active', () => {
    const input = buildAnalyticsInput({ ...base, preset: 'last-7d' as const })
    expect(input.preset).toBe('last-7d')
    expect(input.startAt).toBeUndefined()
    expect(input.endAt).toBeUndefined()
  })

  it('derives the bucket unit from the range span', () => {
    expect(buildAnalyticsInput({ ...base, range: { startAt: 1000, endAt: 2000 } }).unit).toBe('minute')
    expect(buildAnalyticsInput({ ...base, range: { startAt: 1000, endAt: 1000 + 12 * 3600 } }).unit).toBe('hour')
    expect(buildAnalyticsInput({ ...base, range: { startAt: 1000, endAt: 1000 + 3 * 86400 } }).unit).toBe('day')
  })

  it('attaches the entity scope when provided', () => {
    const input = buildAnalyticsInput(base, { scope: { entityType: 'post', entityId: 7 }, limit: 500 })
    expect(input.entityType).toBe('post')
    expect(input.entityId).toBe(7)
    expect(input.limit).toBe(500)
  })
})

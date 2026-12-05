// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'

import { AnalyticsStateProvider } from '@/ui/analytics/analytics-state-context'
import { useAnalyticsState } from '@/ui/analytics/use-analytics-state'
import { ViewsChart } from '@/ui/analytics/ViewsChart'

function ViewsChartRouteHarness() {
  const state = useAnalyticsState()
  return (
    <AnalyticsStateProvider state={state}>
      <ViewsChart />
    </AnalyticsStateProvider>
  )
}

async function renderChart(path: string): Promise<Record<string, unknown>> {
  const stub = installStubKobato({ 'admin.analytics.views': () => ({ points: [] }) })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>{wrapWithI18n(<ViewsChartRouteHarness />)}</MemoryRouter>
    </QueryClientProvider>,
  )
  await waitFor(() => expect(stub.callsFor('admin.analytics.views')).toHaveLength(1))
  return stub.callsFor('admin.analytics.views')[0]!
}

describe('ui/admin/analytics/ViewsChart query input', () => {
  it('sends the minute unit for a ≤1h range', async () => {
    const input = await renderChart('/admin/analytics?startAt=1000&endAt=4600')
    expect(input.unit).toBe('minute')
    expect(input.startAt).toBe(1000)
    expect(input.endAt).toBe(4600)
  })

  it('sends the hour unit for a ≤1d range', async () => {
    const input = await renderChart('/admin/analytics?startAt=1000&endAt=44200')
    expect(input.unit).toBe('hour')
  })

  it('sends the day unit for a multi-day range', async () => {
    const input = await renderChart('/admin/analytics?startAt=1000&endAt=269200')
    expect(input.unit).toBe('day')
  })

  it('always attaches the resolved client timezone', async () => {
    const input = await renderChart('/admin/analytics?startAt=1000&endAt=4600')
    expect(input.clientTimezone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
  })

  it('forwards per-dimension filters from the URL', async () => {
    const input = await renderChart('/admin/analytics?startAt=1000&endAt=4600&country=CN&browser=Chrome')
    expect(input.country).toBe('CN')
    expect(input.browser).toBe('Chrome')
  })

  it('sends the preset instead of the explicit range when a preset is active', async () => {
    const input = await renderChart('/admin/analytics?preset=last-1h')
    expect(input.preset).toBe('last-1h')
    expect(input.startAt).toBeUndefined()
    expect(input.endAt).toBeUndefined()
    expect(input.unit).toBe('minute')
  })
})

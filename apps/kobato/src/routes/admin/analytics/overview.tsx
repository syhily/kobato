import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'

import { queryClient } from '@/lib/query-client'
import { loadRootBootstrap, requireRoleFromBootstrap } from '@/lib/root-bootstrap'
import { AnalyticsDashboard } from '@/ui/analytics/AnalyticsDashboard'
import { useAnalyticsState } from '@/ui/analytics/use-analytics-state'

import type { Route } from './+types/overview'

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const boot = await loadRootBootstrap()
  requireRoleFromBootstrap(boot, 'admin', { pathname: new URL(request.url).pathname })
  await queryClient.query(
    orpcQuery.admin.analytics.overview.queryOptions({
      input: { search: new URL(request.url).searchParams.toString() },
    }),
  )
}

export default function WpAdminAnalyticsOverview() {
  const state = useAnalyticsState()
  const [searchParams] = useSearchParams()
  const { data } = useQuery({
    ...orpcQuery.admin.analytics.overview.queryOptions({ input: { search: searchParams.toString() } }),
    placeholderData: keepPreviousData,
  })
  if (data === undefined) {
    return null
  }
  return <AnalyticsDashboard data={data} state={state} />
}

import { ROLE_LABEL_KEYS } from '@kobato/api/floor/auth/roles'
import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { computeDateRange } from '@kobato/api/floor/utils/date-range'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { type I18nValue, useI18n } from '@kobato/sdk/document/I18nProvider'
import { useQuery } from '@tanstack/react-query'
import { Suspense, use, useState } from 'react'
import { browser } from 'react-dom'

import { queryClient } from '@/lib/query-client'
import { loadRootBootstrap, requireRoleFromBootstrap, rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import { BodyProjectionCard } from '@/ui/dashboard/BodyProjectionCard'
import { pickEmptyStateLineId } from '@/ui/dashboard/empty-state-lines'
import { PendingModerationPanel } from '@/ui/dashboard/PendingModerationPanel'
import { QuickActions } from '@/ui/dashboard/QuickActions'
import { RecentDraftsCard } from '@/ui/dashboard/RecentDraftsCard'
import { RecentPublishedCard } from '@/ui/dashboard/RecentPublishedCard'
import { SearchReindexCard } from '@/ui/dashboard/SearchReindexCard'
import { StatsGrid } from '@/ui/dashboard/StatsGrid'
import { VisitSummaryCard } from '@/ui/dashboard/VisitSummaryCard'

import type { Route } from './+types/dashboard'

export const meta = titleMeta('meta.title.admin.dashboard')

const PENDING_PAGE_SIZE = 3

function dashboardAnalyticsWindows() {
  const now = new Date()
  const hourStartMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours()).getTime()
  const hourEndMs = hourStartMs + 60 * 60 * 1000
  return {
    dayRange: {
      startAt: String(Math.floor(hourStartMs / 1000) - 24 * 60 * 60),
      endAt: String(Math.floor(hourEndMs / 1000)),
    },
    weekRange: computeDateRange('last-7d', new Date(hourEndMs)),
  }
}

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const boot = await loadRootBootstrap()
  requireRoleFromBootstrap(boot, 'author', { pathname: new URL(request.url).pathname })
  const admin = boot.currentUser?.role === 'admin'

  const { dayRange, weekRange } = dashboardAnalyticsWindows()

  await Promise.all([
    admin
      ? queryClient.query(
          orpcQuery.admin.comments.listPendingDashboard.queryOptions({
            input: { kind: 'all', offset: 0, limit: PENDING_PAGE_SIZE },
          }),
        )
      : Promise.resolve(),
    admin
      ? queryClient.query(
          orpcQuery.admin.analytics.counters.queryOptions({
            input: { startAt: dayRange.startAt, endAt: dayRange.endAt },
          }),
        )
      : Promise.resolve(),
    admin
      ? queryClient.query(
          orpcQuery.admin.analytics.views.queryOptions({
            input: { startAt: String(weekRange.startAt), endAt: String(weekRange.endAt) },
          }),
        )
      : Promise.resolve(),
    queryClient.query(orpcQuery.admin.posts.mySummary.queryOptions()),
    queryClient.query(orpcQuery.account.comments.myCounts.queryOptions()),
  ])
}

function greetingForHour(hour: number, t: I18nValue['t']): string {
  if (hour >= 23 || hour < 5) {
    return t('admin.dashboard.greeting.late')
  }
  if (hour < 11) {
    return t('admin.dashboard.greeting.morning')
  }
  if (hour < 14) {
    return t('admin.dashboard.greeting.noon')
  }
  if (hour < 18) {
    return t('admin.dashboard.greeting.afternoon')
  }
  return t('admin.dashboard.greeting.evening')
}

function Greeting({ name }: { name: string }) {
  use(browser())
  const { t } = useI18n()
  const [hour] = useState(() => new Date().getHours())
  return <>{t('admin.dashboard.greeting.line', { greeting: greetingForHour(hour, t), name })}</>
}

export default function DashboardRoute() {
  const { t } = useI18n()
  const { data: boot } = useQuery(rootBootstrapQueryOptions)
  const name = boot?.currentUser?.name ?? ''
  const role = boot?.currentUser?.role ?? 'visitor'
  const isAdmin = role === 'admin'
  const [{ dayRange, weekRange }] = useState(dashboardAnalyticsWindows)

  const { data: pendingModeration = null } = useQuery({
    ...orpcQuery.admin.comments.listPendingDashboard.queryOptions({
      input: { kind: 'all', offset: 0, limit: PENDING_PAGE_SIZE },
    }),
    enabled: isAdmin,
  })
  const { data: visitSummary = null } = useQuery({
    ...orpcQuery.admin.analytics.counters.queryOptions({
      input: { startAt: dayRange.startAt, endAt: dayRange.endAt },
    }),
    enabled: isAdmin,
  })
  const { data: weeklyTrend = null } = useQuery({
    ...orpcQuery.admin.analytics.views.queryOptions({
      input: { startAt: String(weekRange.startAt), endAt: String(weekRange.endAt) },
    }),
    enabled: isAdmin,
  })
  const { data: mySummary } = useQuery(orpcQuery.admin.posts.mySummary.queryOptions())
  const { data: myCommentCounts } = useQuery(orpcQuery.account.comments.myCounts.queryOptions())

  const emptyStateLineId = pickEmptyStateLineId()
  const stats = {
    draftCount: mySummary?.draftCount ?? 0,
    publishedCount: mySummary?.publishedCount ?? 0,
    myCommentsTotal: myCommentCounts?.total ?? 0,
    myCommentsPending: myCommentCounts?.pending ?? 0,
  }
  const recentDrafts = mySummary?.recentDrafts ?? []
  const recentPublished = mySummary?.recentPublished ?? []

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 rounded-lg border bg-card p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">
            <Suspense fallback={name}>
              <Greeting name={name} />
            </Suspense>
          </h1>
          <p className="mt-1 text-muted-foreground">{t('admin.dashboard.role', { role: t(ROLE_LABEL_KEYS[role]) })}</p>
        </div>
        <QuickActions />
      </div>
      {isAdmin && visitSummary !== null && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <VisitSummaryCard summary={visitSummary} weeklyTrend={weeklyTrend} />
          {pendingModeration !== null && (
            <PendingModerationPanel initial={pendingModeration} emptyStateLineId={emptyStateLineId} />
          )}
        </div>
      )}
      <StatsGrid stats={stats} />
      {isAdmin && (
        <div className="grid gap-4 lg:grid-cols-2">
          <SearchReindexCard />
          <BodyProjectionCard />
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <RecentPublishedCard posts={recentPublished} />
        <RecentDraftsCard drafts={recentDrafts} />
      </div>
    </div>
  )
}

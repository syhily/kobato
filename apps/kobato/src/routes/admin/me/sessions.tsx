import type { MySessionItem } from '@kobato/api/contracts/account/self'

import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useSuspenseQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router'

import { queryClient } from '@/lib/query-client'
import { loadRootBootstrap, requireRoleFromBootstrap } from '@/lib/root-bootstrap'
import { MySessionsView } from '@/ui/account/MySessionsView'
import { DEFAULT_MY_SORT, MY_SESSION_SORT_OPTIONS, parseSessionSort } from '@/ui/sessions/sort'

import type { Route } from './+types/sessions'

export const meta = titleMeta('meta.title.admin.mySessions')

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const boot = await loadRootBootstrap()
  requireRoleFromBootstrap(boot, 'visitor', { pathname: new URL(request.url).pathname })
  await queryClient.query(orpcQuery.account.sessions.queryOptions())
}

export default function WpAdminMySessionsRoute() {
  const { data: sessions } = useSuspenseQuery(orpcQuery.account.sessions.queryOptions())
  const [searchParams] = useSearchParams()
  const items = useMemo<MySessionItem[]>(() => {
    const sort = parseSessionSort(searchParams.get('sort'), MY_SESSION_SORT_OPTIONS, DEFAULT_MY_SORT)
    const sorted = [...sessions].sort((a, b) => {
      let cmp = 0
      switch (sort.field) {
        case 'loginTime':
          cmp = a.loginAt.getTime() - b.loginAt.getTime()
          break
        case 'lastActive':
          cmp = a.lastActiveAt.getTime() - b.lastActiveAt.getTime()
          break
      }
      return sort.direction === 'asc' ? cmp : -cmp
    })
    return sorted.map((s) => ({
      sid: s.sid,
      label: s.label,
      ip: s.ip,
      loginAtIso: s.loginAt.toISOString(),
      lastActiveAtIso: s.lastActiveAt.toISOString(),
      expiresAtIso: s.expiresAt.toISOString(),
      isCurrent: s.isCurrent,
    }))
  }, [sessions, searchParams])
  return <MySessionsView items={items} />
}

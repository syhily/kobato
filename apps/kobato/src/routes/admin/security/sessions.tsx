import type { AdminSessionItem } from '@kobato/api/contracts/admin/users'

import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { compareDisplayText } from '@kobato/api/floor/settings/format'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { useSuspenseQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router'

import { queryClient } from '@/lib/query-client'
import { loadRootBootstrap, requireRoleFromBootstrap } from '@/lib/root-bootstrap'
import { SessionsView } from '@/ui/sessions/SessionsView'
import { DEFAULT_ADMIN_SORT, SESSION_SORT_OPTIONS, parseSessionSort } from '@/ui/sessions/sort'

import type { Route } from './+types/sessions'

export const meta = titleMeta('meta.title.admin.sessions')

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const boot = await loadRootBootstrap()
  requireRoleFromBootstrap(boot, 'admin', { pathname: new URL(request.url).pathname })
  await queryClient.query(orpcQuery.admin.users.listSessions.queryOptions())
}

export default function WpAdminSessionsRoute() {
  const { data: all } = useSuspenseQuery(orpcQuery.admin.users.listSessions.queryOptions())
  const { locale } = useI18n()
  const [searchParams] = useSearchParams()
  const items = useMemo<AdminSessionItem[]>(() => {
    const sort = parseSessionSort(searchParams.get('sort'), SESSION_SORT_OPTIONS, DEFAULT_ADMIN_SORT)
    const sorted = [...all].sort((a, b) => {
      let cmp = 0
      switch (sort.field) {
        case 'loginTime':
          cmp = a.loginAt.getTime() - b.loginAt.getTime()
          break
        case 'userName':
          cmp = compareDisplayText(a.userName, b.userName, locale)
          break
        case 'lastActive':
          cmp = a.lastActiveAt.getTime() - b.lastActiveAt.getTime()
          break
      }
      return sort.direction === 'asc' ? cmp : -cmp
    })
    return sorted.map((s) => ({
      sid: s.sid,
      userId: s.userId.toString(),
      userName: s.userName,
      userEmail: s.userEmail,
      userRole: s.userRole,
      label: s.label,
      ip: s.ip,
      loginAtIso: s.loginAt.toISOString(),
      lastActiveAtIso: s.lastActiveAt.toISOString(),
      expiresAtIso: s.expiresAt.toISOString(),
      isCurrent: s.isCurrent,
    }))
  }, [all, locale, searchParams])
  return <SessionsView items={items} />
}

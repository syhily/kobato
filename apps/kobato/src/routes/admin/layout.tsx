import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useQuery } from '@tanstack/react-query'
import { Outlet } from 'react-router'

import type { RouteHandle } from '@/root'

import { queryClient } from '@/lib/query-client'
import { loadRootBootstrap, rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import { AdminErrorFallback } from '@/ui/shell/AdminErrorFallback'
import { AdminShell } from '@/ui/shell/AdminShell'
import { RouteRoleBoundary } from '@/ui/shell/RouteRoleBoundary'
import '@/styles/admin.css'

export const handle: RouteHandle = { postFonts: true, minRole: 'visitor' }

export async function clientLoader() {
  const boot = await loadRootBootstrap()
  const isAdmin = boot.currentUser?.role === 'admin'
  if (isAdmin) {
    await Promise.all([
      queryClient.query(orpcQuery.admin.comments.pendingCount.queryOptions()),
      queryClient.query(orpcQuery.admin.webmentions.pendingCount.queryOptions()),
      queryClient.query(orpcQuery.admin.users.count.queryOptions()),
    ])
  }
}

export { AdminErrorFallback as ErrorBoundary }

export default function WpAdminLayoutRoute() {
  const { data: boot } = useQuery(rootBootstrapQueryOptions)
  const currentUser = boot?.currentUser ?? null
  const isAdmin = currentUser?.role === 'admin'
  const user = {
    id: currentUser?.id ?? '',
    name: currentUser?.name ?? '',
    email: currentUser?.email ?? '',
    role: currentUser?.role ?? null,
  }
  const { data: pendingComments } = useQuery({
    ...orpcQuery.admin.comments.pendingCount.queryOptions(),
    enabled: isAdmin,
  })
  const { data: pendingWebmentionCount } = useQuery({
    ...orpcQuery.admin.webmentions.pendingCount.queryOptions(),
    enabled: isAdmin,
  })
  const { data: userCount } = useQuery({
    ...orpcQuery.admin.users.count.queryOptions(),
    enabled: isAdmin,
  })
  return (
    <>
      <AdminShell
        currentUser={user}
        siteTitle={boot?.blogSettings?.siteIdentity?.title ?? ''}
        pendingCommentCount={pendingComments?.all ?? 0}
        pendingWebmentionCount={pendingWebmentionCount ?? 0}
        userCount={userCount ?? 0}
      >
        <RouteRoleBoundary fallbackMinRole="visitor">
          <Outlet />
        </RouteRoleBoundary>
      </AdminShell>
    </>
  )
}

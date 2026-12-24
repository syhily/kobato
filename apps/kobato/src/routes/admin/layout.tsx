import { hasAtLeast } from '@kobato/api/floor/auth/roles'
import { orpc } from '@kobato/sdk/browser/client'
import { data, Outlet } from 'react-router'

import type { RouteHandle } from '@/root'

import { loadRootBootstrap } from '@/lib/root-bootstrap'
import { AdminErrorFallback } from '@/ui/shell/AdminErrorFallback'
import { AdminShell } from '@/ui/shell/AdminShell'
import { RouteRoleBoundary } from '@/ui/shell/RouteRoleBoundary'

import type { Route } from './+types/layout'

import '@/styles/admin.css'

export const handle: RouteHandle = { postFonts: true, minRole: 'visitor' }

export async function clientLoader() {
  const boot = await loadRootBootstrap()
  const user = boot.currentUser ?? undefined
  const role = user?.role ?? null

  const [pendingComments, pendingWebmentions, userCount] = hasAtLeast(role, 'admin')
    ? await Promise.all([
        orpc.admin.comments.pendingCount(),
        orpc.admin.webmentions.pendingCount(),
        orpc.admin.users.count(),
      ])
    : ([{ all: 0 }, 0, 0] as const)
  return data({
    currentUser: {
      id: user?.id ?? '',
      name: user?.name ?? '',
      email: user?.email ?? '',
      role: user?.role ?? null,
    },
    siteTitle: boot.blogSettings?.siteIdentity?.title ?? '',
    pendingCommentCount: pendingComments.all,
    pendingWebmentionCount: pendingWebmentions,
    userCount,
  })
}

export { AdminErrorFallback as ErrorBoundary }

export default function WpAdminLayoutRoute({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <AdminShell
        currentUser={loaderData.currentUser}
        siteTitle={loaderData.siteTitle}
        pendingCommentCount={loaderData.pendingCommentCount}
        pendingWebmentionCount={loaderData.pendingWebmentionCount}
        userCount={loaderData.userCount}
      >
        <RouteRoleBoundary fallbackMinRole="visitor">
          <Outlet />
        </RouteRoleBoundary>
      </AdminShell>
    </>
  )
}

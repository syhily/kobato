import { Outlet } from 'react-router'

import type { RouteHandle } from '@/root'

import { AdminErrorFallback } from '@/ui/shell/AdminErrorFallback'
import { RouteRoleBoundary } from '@/ui/shell/RouteRoleBoundary'
import '@/styles/admin.css'

export const handle: RouteHandle = { postFonts: true, minRole: 'author' }

export { AdminErrorFallback as ErrorBoundary }

export default function EditorLayoutRoute() {
  return (
    <RouteRoleBoundary fallbackMinRole="author">
      <Outlet />
    </RouteRoleBoundary>
  )
}

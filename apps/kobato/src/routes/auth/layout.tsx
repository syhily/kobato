import { Outlet } from 'react-router'

import { AdminErrorFallback } from '@/ui/shell/AdminErrorFallback'
import '@/styles/admin.css'

export { AdminErrorFallback as ErrorBoundary }

export default function AdminLayoutRoute() {
  return (
    <div className="flex min-h-screen flex-col bg-linear-to-br from-muted/40 via-background to-background text-foreground">
      <div className="flex flex-1 shrink-0 items-center justify-center px-auth-gutter pb-auth-gutter">
        <main className="w-full max-w-130 py-12">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

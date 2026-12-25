import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { isRouteErrorResponse, Outlet, useRouteError } from 'react-router'

import type { RouteHandle } from '@/root'

export const handle: RouteHandle = { minRole: 'admin' }

export function ErrorBoundary() {
  const { t } = useI18n()
  const error = useRouteError()
  const title = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : t('admin.settings.layout.loadFailed')
  const message = isRouteErrorResponse(error)
    ? typeof error.data === 'string'
      ? error.data
      : error.statusText
    : error instanceof Error
      ? error.message
      : t('admin.shell.error.unknown')

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-start justify-center pt-20">
      <div className="w-full max-w-lg space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-6">
        <h2 className="text-lg font-semibold text-destructive">{title}</h2>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
    </div>
  )
}

export default function AdminSettingsLayoutRoute() {
  return <Outlet />
}

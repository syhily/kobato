import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsBundle } from '@kobato/api/floor/settings/types'

import { orpc } from '@kobato/sdk/browser/client'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { isRouteErrorResponse, Outlet, useOutletContext, useRouteError } from 'react-router'

import { isOrpcErrorWithCode } from '@/lib/orpc-error'
import { awaitRootBootstrap } from '@/lib/root-bootstrap'

import type { Route } from './+types/layout'

interface ParentContext {
  currentUser: { id: string; name: string; email: string }
}

export interface SettingsOutletContext extends ParentContext {
  bundle: SettingsBundle
  timeZones: readonly string[]
  masks: SecretMasks
}

export async function clientLoader() {
  await awaitRootBootstrap()
  try {
    return await orpc.admin.settings.bootstrap()
  } catch (error) {
    if (isOrpcErrorWithCode(error, 'SERVICE_UNAVAILABLE')) {
      const message = typeof error.message === 'string' ? error.message : 'Service unavailable'
      throw new Response(message, { status: 503 })
    }
    throw error
  }
}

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
    <div className="flex min-h-admin-content-min items-start justify-center pt-20">
      <div className="w-full max-w-lg space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-6">
        <h2 className="text-lg font-semibold text-destructive">{title}</h2>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
    </div>
  )
}

export default function AdminSettingsLayoutRoute({ loaderData }: Route.ComponentProps) {
  const parent = useOutletContext<ParentContext>()
  const context: SettingsOutletContext = {
    ...parent,
    bundle: loaderData.bundle,
    timeZones: loaderData.timeZones,
    masks: loaderData.masks,
  }
  return <Outlet context={context} />
}

import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { useCallback } from 'react'
import { useNavigate } from 'react-router'

import type { RouteHandle } from '@/root'

import { isOrpcErrorWithCode } from '@/lib/orpc-error'
import { queryClient } from '@/lib/query-client'
import { loadRootBootstrap, requireRoleFromBootstrap } from '@/lib/root-bootstrap'
import { settingsBootstrapQueryOptions } from '@/ui/settings/shell/settings-cache'
import { SettingsWorkspace } from '@/ui/settings/shell/SettingsWorkspace'

import type { Route } from './+types/index'

export const meta = titleMeta('meta.title.admin.settings')

export const handle: RouteHandle = { minRole: 'admin' }

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const boot = await loadRootBootstrap()
  requireRoleFromBootstrap(boot, 'admin', { pathname: new URL(request.url).pathname })
  try {
    await queryClient.query(settingsBootstrapQueryOptions)
  } catch (error) {
    if (isOrpcErrorWithCode(error, 'SERVICE_UNAVAILABLE')) {
      throw new Response(error.message, { status: 503 })
    }
    throw error
  }
}

export default function SettingsPage() {
  const navigate = useNavigate()
  const onClose = useCallback(() => {
    void navigate(-1)
  }, [navigate])

  return <SettingsWorkspace onClose={onClose} />
}

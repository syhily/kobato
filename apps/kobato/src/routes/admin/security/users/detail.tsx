import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { orpc } from '@kobato/sdk/browser/client'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'

import { loadRootBootstrap, requireRoleFromBootstrap, rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import { UserDetailView } from '@/ui/users/UserDetailView'

import type { Route } from './+types/detail'

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const boot = await loadRootBootstrap()
  requireRoleFromBootstrap(boot, 'admin', { pathname: new URL(request.url).pathname })
  return { passkeyEnabled: await orpc.admin.users.passkeyFlag() }
}

export const meta = titleMeta('meta.title.admin.userDetail')

export default function WpAdminUserDetailRoute({ loaderData, params }: Route.ComponentProps) {
  const navigate = useNavigate()
  const { data: boot } = useQuery(rootBootstrapQueryOptions)
  const currentUserId = boot?.currentUser?.id ?? ''
  return (
    <UserDetailView
      userId={params.id ?? ''}
      currentUserId={currentUserId}
      navigate={navigate}
      passkeyEnabled={loaderData.passkeyEnabled}
    />
  )
}

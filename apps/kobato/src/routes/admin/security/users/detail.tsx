import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'

import { queryClient } from '@/lib/query-client'
import { loadRootBootstrap, requireRoleFromBootstrap, rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import { UserDetailView } from '@/ui/users/UserDetailView'

import type { Route } from './+types/detail'

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const boot = await loadRootBootstrap()
  requireRoleFromBootstrap(boot, 'admin', { pathname: new URL(request.url).pathname })
  await queryClient.query(orpcQuery.admin.users.passkeyFlag.queryOptions())
}

export const meta = titleMeta('meta.title.admin.userDetail')

export default function WpAdminUserDetailRoute({ params }: Route.ComponentProps) {
  const { data: passkeyEnabled } = useSuspenseQuery(orpcQuery.admin.users.passkeyFlag.queryOptions())
  const navigate = useNavigate()
  const { data: boot } = useQuery(rootBootstrapQueryOptions)
  const currentUserId = boot?.currentUser?.id ?? ''
  return (
    <UserDetailView
      userId={params.id ?? ''}
      currentUserId={currentUserId}
      navigate={navigate}
      passkeyEnabled={passkeyEnabled}
    />
  )
}

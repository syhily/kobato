import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useSuspenseQuery } from '@tanstack/react-query'

import { queryClient } from '@/lib/query-client'
import { loadRootBootstrap, requireRoleFromBootstrap } from '@/lib/root-bootstrap'
import { MyProfileView } from '@/ui/account/MyProfileView'

import type { Route } from './+types/profile'

export const meta = titleMeta('meta.title.admin.profile')

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const boot = await loadRootBootstrap()
  requireRoleFromBootstrap(boot, 'visitor', { pathname: new URL(request.url).pathname })
  await Promise.all([
    queryClient.query(orpcQuery.account.profile.queryOptions()),
    queryClient.query(orpcQuery.account.comments.myCounts.queryOptions()),
  ])
}

export default function WpAdminMyProfileRoute() {
  const { data: profile } = useSuspenseQuery(orpcQuery.account.profile.queryOptions())
  const { data: counts } = useSuspenseQuery(orpcQuery.account.comments.myCounts.queryOptions())
  return (
    <MyProfileView
      user={profile.user}
      counts={counts}
      passkeyEnabled={profile.passkeyEnabled}
      mailReady={profile.mailReady}
    />
  )
}

import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { orpc } from '@kobato/sdk/browser/client'
import { data } from 'react-router'

import { awaitRootBootstrap, requireRoleFromBootstrap } from '@/lib/root-bootstrap'
import { MyProfileView } from '@/ui/account/MyProfileView'

import type { Route } from './+types/profile'

export const meta = titleMeta('meta.title.admin.profile')

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const boot = await awaitRootBootstrap()
  requireRoleFromBootstrap(boot, 'visitor', { pathname: new URL(request.url).pathname })
  const [profile, myCounts] = await Promise.all([orpc.account.profile(), orpc.account.comments.myCounts()])
  return data({
    user: profile.user,
    counts: myCounts,
    passkeyEnabled: profile.passkeyEnabled,
    mailReady: profile.mailReady,
  })
}

export default function WpAdminMyProfileRoute({ loaderData }: Route.ComponentProps) {
  return (
    <MyProfileView
      user={loaderData.user}
      counts={loaderData.counts}
      passkeyEnabled={loaderData.passkeyEnabled}
      mailReady={loaderData.mailReady}
    />
  )
}

import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import type { RouteHandle } from '@/root'

import { FriendsView } from '@/ui/friends/FriendsView'

export const meta = titleMeta('meta.title.admin.friends')

export const handle: RouteHandle = { minRole: 'admin' }

export default function WpAdminFriendsRoute() {
  return <FriendsView />
}

import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import type { RouteHandle } from '@/root'

import { UsersView } from '@/ui/users/UsersView'

export const meta = titleMeta('meta.title.admin.users')

export const handle: RouteHandle = { minRole: 'admin' }

export default function WpAdminUsersRoute() {
  return <UsersView />
}

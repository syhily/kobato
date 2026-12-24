import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { useQuery } from '@tanstack/react-query'

import type { RouteHandle } from '@/root'

import { rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import { CommentsView } from '@/ui/comments/CommentsView'

export const meta = titleMeta('meta.title.admin.comments')

export const handle: RouteHandle = { minRole: 'admin' }

export default function WpAdminCommentsRoute() {
  const { data: boot } = useQuery(rootBootstrapQueryOptions)
  const currentUser = boot?.currentUser ?? null
  return <CommentsView currentUserName={currentUser?.name ?? ''} currentUserEmail={currentUser?.email ?? ''} />
}

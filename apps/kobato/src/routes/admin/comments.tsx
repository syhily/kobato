import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { useOutletContext } from 'react-router'

import { guardLoader } from '@/lib/guard-loader'
import { CommentsView } from '@/ui/comments/CommentsView'

export const clientLoader = guardLoader('admin')

export const meta = titleMeta('meta.title.admin.comments')

export default function WpAdminCommentsRoute() {
  const { currentUser } = useOutletContext<{
    currentUser: { id: string; name: string; email: string }
  }>()
  return <CommentsView currentUserName={currentUser.name} currentUserEmail={currentUser.email} />
}

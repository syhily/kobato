import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { useNavigate } from 'react-router'

import type { RouteHandle } from '@/root'

import { PostEditorRoute } from '@/ui/posts/PostEditorRoute'

import type { Route } from './+types/edit'

export const meta = titleMeta('meta.title.editor.postEdit')

export const handle: RouteHandle = { minRole: 'author' }

export default function WpAdminPostEditRoute({ params }: Route.ComponentProps) {
  const navigate = useNavigate()
  return <PostEditorRoute postId={params.id ?? ''} navigate={navigate} />
}

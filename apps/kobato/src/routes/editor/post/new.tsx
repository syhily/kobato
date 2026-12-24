import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { useNavigate } from 'react-router'

import type { RouteHandle } from '@/root'

import { PostEditorShell } from '@/ui/posts/PostEditorShell'

export const meta = titleMeta('meta.title.editor.postNew')

export const handle: RouteHandle = { minRole: 'author' }

export default function WpAdminPostNewRoute() {
  const navigate = useNavigate()
  return <PostEditorShell mode="create" navigate={navigate} />
}

import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { useNavigate } from 'react-router'

import { guardLoader } from '@/lib/guard-loader'
import { PostEditorShell } from '@/ui/posts/PostEditorShell'

export const clientLoader = guardLoader('author')

export const meta = titleMeta('meta.title.editor.postNew')

export default function WpAdminPostNewRoute() {
  const navigate = useNavigate()
  return <PostEditorShell mode="create" navigate={navigate} />
}

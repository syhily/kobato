import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { useNavigate } from 'react-router'

import type { RouteHandle } from '@/root'

import { PageEditorRoute } from '@/ui/pages/PageEditorRoute'

import type { Route } from './+types/edit'

export const meta = titleMeta('meta.title.editor.pageEdit')

export const handle: RouteHandle = { minRole: 'admin' }

export default function WpAdminPageEditRoute({ params }: Route.ComponentProps) {
  const navigate = useNavigate()
  return <PageEditorRoute pageId={params.id ?? ''} navigate={navigate} />
}

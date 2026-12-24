import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { useNavigate } from 'react-router'

import type { RouteHandle } from '@/root'

import { PageEditorShell } from '@/ui/pages/PageEditorShell'

export const meta = titleMeta('meta.title.editor.pageNew')

export const handle: RouteHandle = { minRole: 'admin' }

export default function WpAdminPageNewRoute() {
  const navigate = useNavigate()
  return <PageEditorShell mode="create" navigate={navigate} />
}

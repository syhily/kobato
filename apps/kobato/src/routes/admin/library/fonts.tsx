import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import type { RouteHandle } from '@/root'

import { FontsView } from '@/ui/fonts/FontsView'

export const meta = titleMeta('meta.title.admin.fonts')

export const handle: RouteHandle = { minRole: 'admin' }

export default function AdminLibraryFontsRoute() {
  return <FontsView />
}

import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import { guardLoader } from '@/lib/guard-loader'
import { FontsView } from '@/ui/fonts/FontsView'

export const clientLoader = guardLoader('admin')

export const meta = titleMeta('meta.title.admin.fonts')

export default function AdminLibraryFontsRoute() {
  return <FontsView />
}

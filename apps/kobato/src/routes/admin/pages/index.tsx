import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import { guardLoader } from '@/lib/guard-loader'
import { PagesView } from '@/ui/pages/PagesView'

export const clientLoader = guardLoader('admin')

export const meta = titleMeta('meta.title.admin.pages')

export default function WpAdminPagesRoute() {
  return <PagesView />
}

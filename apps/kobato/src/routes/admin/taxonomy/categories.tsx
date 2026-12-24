import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import { guardLoader } from '@/lib/guard-loader'
import { CategoriesView } from '@/ui/categories/CategoriesView'

export const clientLoader = guardLoader('admin')

export const meta = titleMeta('meta.title.admin.categories')

export default function WpAdminCategoriesRoute() {
  return <CategoriesView />
}

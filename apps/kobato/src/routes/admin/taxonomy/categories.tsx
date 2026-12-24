import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import type { RouteHandle } from '@/root'

import { CategoriesView } from '@/ui/categories/CategoriesView'

export const meta = titleMeta('meta.title.admin.categories')

export const handle: RouteHandle = { minRole: 'admin' }

export default function WpAdminCategoriesRoute() {
  return <CategoriesView />
}

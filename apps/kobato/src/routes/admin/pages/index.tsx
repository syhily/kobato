import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import type { RouteHandle } from '@/root'

import { PagesView } from '@/ui/pages/PagesView'

export const meta = titleMeta('meta.title.admin.pages')

export const handle: RouteHandle = { minRole: 'admin' }

export default function WpAdminPagesRoute() {
  return <PagesView />
}

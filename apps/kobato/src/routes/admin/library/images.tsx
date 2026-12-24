import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import type { RouteHandle } from '@/root'

import { ImagesView } from '@/ui/images/ImagesView'

export const meta = titleMeta('meta.title.admin.images')

export const handle: RouteHandle = { minRole: 'author' }

export default function WpAdminImagesRoute() {
  return <ImagesView />
}

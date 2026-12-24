import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import type { RouteHandle } from '@/root'

import { TagsView } from '@/ui/tags/TagsView'

export const meta = titleMeta('meta.title.admin.tags')

export const handle: RouteHandle = { minRole: 'author' }

export default function WpAdminTagsRoute() {
  return <TagsView />
}

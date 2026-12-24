import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import { guardLoader } from '@/lib/guard-loader'
import { TagsView } from '@/ui/tags/TagsView'

export const clientLoader = guardLoader('author')

export const meta = titleMeta('meta.title.admin.tags')

export default function WpAdminTagsRoute() {
  return <TagsView />
}

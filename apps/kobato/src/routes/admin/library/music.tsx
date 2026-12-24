import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import type { RouteHandle } from '@/root'

import { MusicsView } from '@/ui/music/MusicsView'

export const meta = titleMeta('meta.title.admin.music')

export const handle: RouteHandle = { minRole: 'author' }

export default function WpAdminMusicsRoute() {
  return <MusicsView />
}

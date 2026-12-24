import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'

import type { RouteHandle } from '@/root'

import { AddMusicView } from '@/ui/music/AddMusicView'

export const meta = titleMeta('meta.title.admin.musicAdd')

export const handle: RouteHandle = { minRole: 'author' }

export default function AdminMusicAddRoute() {
  return <AddMusicView />
}

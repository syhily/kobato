import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { useNavigate } from 'react-router'

import { loadRootBootstrap, requireRoleFromBootstrap } from '@/lib/root-bootstrap'
import { MusicDetailView } from '@/ui/music/MusicDetailView'

import type { Route } from './+types/detail'

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const boot = await loadRootBootstrap()
  requireRoleFromBootstrap(boot, 'author', { pathname: new URL(request.url).pathname })
}

export const meta = titleMeta('meta.title.admin.musicDetail')

export default function AdminMusicDetailRoute({ params }: Route.ComponentProps) {
  const navigate = useNavigate()
  return <MusicDetailView id={params.id ?? ''} navigate={navigate} />
}

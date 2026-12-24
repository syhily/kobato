import { parseCommentEntity, serializeCommentEntity } from '@kobato/api/contracts/public/comments'
import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { orpc } from '@kobato/sdk/browser/client'
import { useQuery } from '@tanstack/react-query'
import { data } from 'react-router'

import { loadRootBootstrap, requireRoleFromBootstrap, rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import { MyCommentsView } from '@/ui/account/MyCommentsView'

import type { Route } from './+types/comments'

export const meta = titleMeta('meta.title.admin.myComments')

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const boot = await loadRootBootstrap()
  requireRoleFromBootstrap(boot, 'visitor', { pathname: new URL(request.url).pathname })
  const url = new URL(request.url)
  const entity = parseCommentEntity(url.searchParams.get('entity'))
  const entityValue = entity ? serializeCommentEntity(entity) : null

  const { entities } = await orpc.account.comments.searchMineEntities({})
  const entityOptions = [...entities]

  if (entity && !entityOptions.some((o) => o.value === entityValue)) {
    const resolved = await orpc.account.comments.resolveEntity({ entity: entityValue! })
    if (resolved !== null) {
      entityOptions.unshift(resolved)
    }
  }

  return data({ entityOptions })
}

export default function WpAdminMyCommentsRoute({ loaderData }: Route.ComponentProps) {
  const { data: boot } = useQuery(rootBootstrapQueryOptions)
  const currentUser = boot?.currentUser ?? { id: '', name: '', email: '' }
  return <MyCommentsView {...loaderData} currentUser={currentUser} />
}

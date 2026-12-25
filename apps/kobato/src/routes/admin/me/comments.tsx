import { parseCommentEntity, serializeCommentEntity } from '@kobato/api/contracts/public/comments'
import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'

import { queryClient } from '@/lib/query-client'
import { loadRootBootstrap, requireRoleFromBootstrap, rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import { MyCommentsView } from '@/ui/account/MyCommentsView'

import type { Route } from './+types/comments'

export const meta = titleMeta('meta.title.admin.myComments')

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const boot = await loadRootBootstrap()
  requireRoleFromBootstrap(boot, 'visitor', { pathname: new URL(request.url).pathname })
  const entity = parseCommentEntity(new URL(request.url).searchParams.get('entity'))
  const entityValue = entity ? serializeCommentEntity(entity) : null
  const { entities } = await queryClient.query(
    orpcQuery.account.comments.searchMineEntities.queryOptions({ input: {} }),
  )
  if (entityValue !== null && !entities.some((o) => o.value === entityValue)) {
    await queryClient.query(orpcQuery.account.comments.resolveEntity.queryOptions({ input: { entity: entityValue } }))
  }
}

export default function WpAdminMyCommentsRoute() {
  const { data: boot } = useQuery(rootBootstrapQueryOptions)
  const currentUser = boot?.currentUser ?? { id: '', name: '', email: '' }
  const [searchParams] = useSearchParams()
  const entity = parseCommentEntity(searchParams.get('entity'))
  const entityValue = entity ? serializeCommentEntity(entity) : null

  const { data: listed } = useSuspenseQuery(orpcQuery.account.comments.searchMineEntities.queryOptions({ input: {} }))
  const needsResolve = entityValue !== null && !listed.entities.some((o) => o.value === entityValue)
  const { data: resolved } = useQuery({
    ...orpcQuery.account.comments.resolveEntity.queryOptions({ input: { entity: entityValue ?? '' } }),
    enabled: needsResolve,
  })

  const baseOptions = [...listed.entities]
  if (needsResolve && resolved !== undefined && resolved !== null) {
    baseOptions.unshift(resolved)
  }
  return <MyCommentsView entityOptions={baseOptions} currentUser={currentUser} />
}

import { idFromString } from '@kobato/api/floor/utils/id'
import { adminFriendsContract } from '@kobato/api/rpc/admin/friends'
import { deleteFriend } from '@kobato/db/sqlite/operations/engagement/friend'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { listFriendsForAdmin, upsertAdminFriend } from '@kobato/server/domains/friends/service'
import { simpleEntityAuditActions } from '@kobato/server/http/controllers/admin/entity-shared'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { contentWrite } from '@kobato/server/http/rpc-cache'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

const impl = implementForAccess(adminFriendsContract, 'admin')
const auditActions = simpleEntityAuditActions('friend')

const list = impl.list.handler(({ input, context }) =>
  listFriendsForAdmin(context.db, {
    q: input.q,
    includeHidden: input.includeHidden,
    visible: input.visible,
    offset: input.offset,
    limit: input.limit,
  }),
)

const upsert = impl.upsert.use(contentWrite).handler(async ({ input, context }) => {
  const id = input.id !== undefined ? idFromString(input.id) : undefined
  const friend = await upsertAdminFriend(context.db, {
    id,
    website: input.website,
    description: input.description ?? null,
    homepage: input.homepage,
    poster: input.poster,
    rssUrl: input.rssUrl ?? null,
    visible: input.visible,
  })
  recordAuditEventFromContext(context, {
    action: id === undefined ? auditActions.created : auditActions.updated,
    resourceType: 'friend',
    resourceId: friend.id,
  })
  return { friend }
})

const remove = impl.delete.use(contentWrite).handler(async ({ input, context }) => {
  const id = idFromString(input.id)
  if (!(await deleteFriend(context.db, id))) {
    throw new DomainError('NOT_FOUND', descriptorFor('friends.error.notFound'))
  }
  recordAuditEventFromContext(context, {
    action: auditActions.deleted,
    resourceType: 'friend',
    resourceId: input.id,
  })
})

export const adminFriendsRouter = impl.router({ list, upsert, delete: remove })

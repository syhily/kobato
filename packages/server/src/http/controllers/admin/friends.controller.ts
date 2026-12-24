import type { UpsertFriendInput } from '@kobato/api/contracts/admin/friends'

import { adminFriendsContract } from '@kobato/api/rpc/admin/friends'
import { deleteFriend as deleteAdminFriend } from '@kobato/db/sqlite/operations/engagement/friend'

import { listFriendsForAdmin, upsertAdminFriend } from '../../../domains/friends/service'
import { implementAdmin } from '../../orpc-base'
import { contentWrite } from '../../rpc-cache'
import { makeSimpleEntityVerbs } from './entity-shared'

const impl = implementAdmin(adminFriendsContract)

const list = impl.list.handler(({ input, context }) =>
  listFriendsForAdmin(context.db, {
    q: input.q,
    includeHidden: input.includeHidden,
    visible: input.visible,
    offset: input.offset,
    limit: input.limit,
  }),
)

const verbs = makeSimpleEntityVerbs({
  entity: 'friend',
  key: 'friend',
  notFoundMessage: 'friends.error.notFound',
  passViewer: false,
  domainInput: (id, input: UpsertFriendInput) => ({
    id,
    website: input.website,
    description: input.description ?? null,
    homepage: input.homepage,
    poster: input.poster,
    rssUrl: input.rssUrl ?? null,
    visible: input.visible,
  }),
  upsert: upsertAdminFriend,
  remove: deleteAdminFriend,
})

const upsert = impl.upsert.use(contentWrite).handler(verbs.upsert)

const remove = impl.delete.use(contentWrite).handler(verbs.delete)

export const adminFriendsRouter = impl.router({ list, upsert, delete: remove })

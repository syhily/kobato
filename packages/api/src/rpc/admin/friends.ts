import {
  adminFriendUpsertOutputDto,
  adminFriendsListOutputDto,
  friendIdSchema,
  listFriendsSchema,
  upsertFriendSchema,
} from '@kobato/api/contracts/admin/friends'
import { voidOutput } from '@kobato/api/contracts/primitives'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminFriendsContract = {
  list: defineQuery({ access: 'admin' }).input(listFriendsSchema).output(adminFriendsListOutputDto),
  upsert: defineMutation({ access: 'admin' })
    .input(upsertFriendSchema)
    .output(adminFriendUpsertOutputDto)
    .meta(
      auditMeta(upsertFriendSchema, adminFriendUpsertOutputDto, {
        resourceType: 'friend',
        action: (input) => (input.id === undefined ? 'friend_created' : 'friend_updated'),
        resourceId: (_input, output) => output.friend.id,
      }),
    ),
  delete: defineMutation({ access: 'admin' })
    .input(friendIdSchema)
    .output(voidOutput)
    .meta(
      auditMeta(friendIdSchema, voidOutput, {
        resourceType: 'friend',
        action: 'friend_deleted',
        resourceId: (input) => input.id,
      }),
    ),
}

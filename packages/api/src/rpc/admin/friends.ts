import {
  adminFriendUpsertOutputDto,
  adminFriendsListOutputDto,
  friendIdSchema,
  listFriendsSchema,
  upsertFriendSchema,
} from '@kobato/api/contracts/admin/friends'
import { voidOutput } from '@kobato/api/contracts/primitives'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminFriendsContract = {
  list: defineQuery({ access: 'admin' }).input(listFriendsSchema).output(adminFriendsListOutputDto),
  upsert: defineMutation({ access: 'admin' }).input(upsertFriendSchema).output(adminFriendUpsertOutputDto),
  delete: defineMutation({ access: 'admin' }).input(friendIdSchema).output(voidOutput),
}

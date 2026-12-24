import {
  adminFriendUpsertOutputDto,
  adminFriendsListOutputDto,
  friendIdSchema,
  listFriendsSchema,
  upsertFriendSchema,
} from '../../contracts/admin/friends'
import { voidOutput } from '../../contracts/primitives'
import { defineMutation, defineQuery } from '../define-procedure'

export const adminFriendsContract = {
  list: defineQuery().input(listFriendsSchema).output(adminFriendsListOutputDto),
  upsert: defineMutation().input(upsertFriendSchema).output(adminFriendUpsertOutputDto),
  delete: defineMutation().input(friendIdSchema).output(voidOutput),
}

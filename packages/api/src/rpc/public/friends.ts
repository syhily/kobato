import { friendsApplyOutputSchema, applyFriendSchema } from '@kobato/api/contracts/public/friends'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export const friendsContract = {
  submit: defineMutation({ access: 'public' }).input(applyFriendSchema).output(friendsApplyOutputSchema),
}

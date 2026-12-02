import { friendsApplyOutputSchema, applyFriendSchema } from '@kobato/api/contracts/public/friends'
import { defineProcedure } from '@kobato/api/rpc/define-procedure'

export const friendsContract = {
  submit: defineProcedure({ method: 'POST', path: '/friends/submit' })
    .input(applyFriendSchema)
    .output(friendsApplyOutputSchema),
}

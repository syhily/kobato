import { friendsApplyOutputSchema, applyFriendSchema } from '../../contracts/public/friends'
import { defineProcedure } from '../define-procedure'

export const friendsContract = {
  submit: defineProcedure({ method: 'POST', path: '/friends/submit' })
    .input(applyFriendSchema)
    .output(friendsApplyOutputSchema),
}

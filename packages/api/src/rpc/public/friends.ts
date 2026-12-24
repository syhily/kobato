import { friendsApplyOutputSchema, applyFriendSchema } from '../../contracts/public/friends'
import { defineMutation } from '../define-procedure'

export const friendsContract = {
  submit: defineMutation().input(applyFriendSchema).output(friendsApplyOutputSchema),
}

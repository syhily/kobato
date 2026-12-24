import {
  avatarFindInputSchema,
  avatarFindOutputSchema,
  avatarImageInputSchema,
  avatarImageOutputSchema,
} from '@kobato/api/contracts/public/avatar'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const avatarContract = {
  find: defineQuery({ access: 'public', publicRead: true }).input(avatarFindInputSchema).output(avatarFindOutputSchema),
  image: defineQuery({ access: 'public', publicRead: true })
    .input(avatarImageInputSchema)
    .output(avatarImageOutputSchema),
}

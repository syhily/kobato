import {
  avatarFindInputSchema,
  avatarFindOutputSchema,
  avatarImageInputSchema,
  avatarImageOutputSchema,
} from '../../contracts/public/avatar'
import { defineQuery } from '../define-procedure'

export const avatarContract = {
  find: defineQuery({ publicRead: true }).input(avatarFindInputSchema).output(avatarFindOutputSchema),
  image: defineQuery({ publicRead: true }).input(avatarImageInputSchema).output(avatarImageOutputSchema),
}

import { githubAvatarOutputSchema, githubReleaseOutputSchema } from '../../contracts/public/github'
import { defineQuery } from '../define-procedure'

export const githubContract = {
  avatar: defineQuery({ publicRead: true }).output(githubAvatarOutputSchema),
  release: defineQuery({ publicRead: true }).output(githubReleaseOutputSchema),
}

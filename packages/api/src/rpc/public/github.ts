import { githubAvatarOutputSchema, githubReleaseOutputSchema } from '@kobato/api/contracts/public/github'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const githubContract = {
  avatar: defineQuery({ publicRead: true }).output(githubAvatarOutputSchema),
  release: defineQuery({ publicRead: true }).output(githubReleaseOutputSchema),
}

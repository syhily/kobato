import { avatarImageUrl } from '@kobato/api/floor/assets/avatar'
import { avatarContract } from '@kobato/api/rpc/public/avatar'
import { resolveAvatarForEmail } from '@kobato/server/domains/engagement/comments/avatar'
import { implementForAccess, resourceRateLimit } from '@kobato/server/http/orpc-base'

const impl = implementForAccess(avatarContract, 'public')

const findAvatar = impl.find.use(resourceRateLimit).handler(async ({ input, context }) => {
  const hash = await resolveAvatarForEmail(input.email, context.settings)
  return { avatar: avatarImageUrl(hash) }
})

export const avatarRouter = impl.router({ find: findAvatar })

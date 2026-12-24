import type { ResourceRedirect } from '@kobato/api/contracts/primitives'
import type { AvatarImageInput, AvatarImageOutput } from '@kobato/api/contracts/public/avatar'
import type { HandlerContext } from '@kobato/server/http/request-context'

import { avatarImageUrl } from '@kobato/api/floor/assets/avatar'
import { contentEtag } from '@kobato/api/floor/utils/etag'
import { avatarContract } from '@kobato/api/rpc/public/avatar'
import {
  defaultAvatarPath,
  resolveAvatarForEmail,
  resolveAvatarSize,
  serveAvatar,
} from '@kobato/server/domains/engagement/comments/avatar'
import { implementForAccess, localizedOrpcError, rateLimitByIp, resourceRateLimit } from '@kobato/server/http/orpc-base'
import { resourceAnswer } from '@kobato/server/http/pipelines/resource-read'
import { tryKeyedRateLimit } from '@kobato/server/infra/rate-limit'

const impl = implementForAccess(avatarContract, 'public')

const AVATAR_CACHE_CONTROL = 'public, max-age=604800'

export const AVATAR_REPRESENTATION = {
  contentType: 'image/png',
  cacheControl: AVATAR_CACHE_CONTROL,
  contentLanguage: null,
} as const

const AVATAR_IP_RATE_BUCKET = { windowSeconds: 60, maxAttempts: 3000 }
const AVATAR_RATE_BUCKET = { windowSeconds: 1, maxAttempts: 5 }

function avatarRedirect(context: HandlerContext): ResourceRedirect {
  return { kind: 'redirect', location: defaultAvatarPath(context.settings), cacheControl: null }
}

const findAvatar = impl.find.use(resourceRateLimit).handler(async ({ input, context }) => {
  const hash = await resolveAvatarForEmail(input.email, context.settings)
  return { avatar: avatarImageUrl(hash) }
})

async function avatarImageAnswer(input: AvatarImageInput, context: HandlerContext): Promise<AvatarImageOutput> {
  const { exceeded } = await tryKeyedRateLimit(`rate-limit:avatar:${input.hash.toLowerCase()}`, AVATAR_RATE_BUCKET)
  if (exceeded) {
    throw localizedOrpcError(context, 'TOO_MANY_REQUESTS', 'error.api.rateLimited')
  }
  if (input.hash === '') {
    return avatarRedirect(context)
  }
  const avatar = await serveAvatar(context.db, input.hash, resolveAvatarSize(input.size), context.settings)
  if (avatar.kind === 'redirect') {
    return avatarRedirect(context)
  }
  return resourceAnswer(
    {
      ifNoneMatch: input.ifNoneMatch,
      etag: await contentEtag(avatar.buffer),
      body: () => new Blob([new Uint8Array(avatar.buffer)], { type: AVATAR_REPRESENTATION.contentType }),
    },
    AVATAR_REPRESENTATION,
  )
}

const image = impl.image
  .use(rateLimitByIp('avatar-ip', AVATAR_IP_RATE_BUCKET))
  .handler(async ({ input, context }) => avatarImageAnswer(input, context))

export const avatarRouter = impl.router({
  find: findAvatar,
  image,
})

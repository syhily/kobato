import { friendsContract } from '@kobato/api/rpc/public/friends'
import { applyFriend } from '@kobato/server/domains/friends/service'
import { implementForAccess, resourceRateLimit } from '@kobato/server/http/orpc-base'
import { requireEmailEnv } from '@kobato/server/infra/email/env'

const impl = implementForAccess(friendsContract, 'public').use(resourceRateLimit)

const submit = impl.submit.handler(async ({ input, context }) => {
  await applyFriend(
    context.db,
    {
      website: input.website,
      homepage: input.homepage,
      description: input.description,
      poster: input.poster,
      rssUrl: input.rssUrl,
    },
    requireEmailEnv(context.settings, context.runtime.mail.resolveTransport),
  )
  return { ok: true as const }
})

export const friendsRouter = impl.router({
  submit,
})

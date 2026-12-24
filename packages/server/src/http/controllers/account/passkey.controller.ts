import { passkeyContract } from '@kobato/api/rpc/account/passkey'
import { generateAuthenticationOptions } from '@kobato/server/domains/identity/passkey/service'
import { signInWithPasskey } from '@kobato/server/domains/identity/passkey/signin'
import { safeActionRedirect, authFlowOutputOf } from '@kobato/server/http/controllers/account/auth-shared'
import { implementForAccess, passkeyGuard } from '@kobato/server/http/orpc-base'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { tryPasskeyAuthBeginRateLimit } from '@kobato/server/infra/rate-limit'

const authBegin = implementForAccess(passkeyContract, 'public')
  .authBegin.use(passkeyGuard)
  .handler(async ({ input, context }) => {
    const limit = await tryPasskeyAuthBeginRateLimit(context.clientAddress)
    if (limit.exceeded) {
      throw new DomainError('TOO_MANY_REQUESTS', descriptorFor('auth.passkey.error.rateLimited'))
    }
    const { options } = await generateAuthenticationOptions(context.db, input.email, context.settings)
    return { options }
  })

const authFinish = implementForAccess(passkeyContract, 'public').authFinish.handler(async ({ input, context }) => {
  const result = await signInWithPasskey(
    context,
    { response: input.response, challenge: input.challenge },
    safeActionRedirect(input.redirectTo, context),
  )
  return authFlowOutputOf(result, context)
})

export const passkeyRouter = implementForAccess(passkeyContract, 'public').router({
  authBegin,
  authFinish,
})

import { passkeyContract } from '@kobato/api/rpc/account/passkey'

import { generateAuthenticationOptions } from '../../../domains/auth/passkey/service'
import { signInWithPasskey } from '../../../domains/auth/passkey/signin'
import { DomainError, descriptorFor } from '../../../infra/http/errors'
import { tryPasskeyAuthBeginRateLimit } from '../../../infra/rate-limit'
import { implementPublic, passkeyGuard } from '../../orpc-base'
import { authFlowContext, authFlowFormData, safeActionRedirect, authFlowOutputOf } from './auth-shared'

const authBegin = implementPublic(passkeyContract)
  .authBegin.use(passkeyGuard)
  .handler(async ({ input, context }) => {
    const limit = await tryPasskeyAuthBeginRateLimit(context.clientAddress)
    if (limit.exceeded) {
      throw new DomainError('TOO_MANY_REQUESTS', descriptorFor('auth.passkey.error.rateLimited'))
    }
    const { options } = await generateAuthenticationOptions(context.db, input.email)
    return { options }
  })

const authFinish = implementPublic(passkeyContract).authFinish.handler(async ({ input, context }) => {
  const result = await signInWithPasskey(
    authFlowContext(context),
    context.request,
    authFlowFormData({ passkey_response: input.response, passkey_challenge: input.challenge }),
    safeActionRedirect(input.redirectTo, context),
  )
  return authFlowOutputOf(result, context)
})

export const passkeyRouter = implementPublic(passkeyContract).router({
  authBegin,
  authFinish,
})

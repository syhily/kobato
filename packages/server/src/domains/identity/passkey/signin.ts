import type { AuthFlowContext, AuthFlowResult } from '@kobato/server/domains/identity/shared'

import { parsePasskeyAuthenticationResponse } from '@kobato/api/contracts/account/passkey'
import { isPasskeyEnabled } from '@kobato/server/domains/identity/passkey/gate'
import { verifyAuthenticationResponse } from '@kobato/server/domains/identity/passkey/service'
import { establishLoginSession } from '@kobato/server/domains/identity/primitives'
import { authFlowError } from '@kobato/server/domains/identity/shared'
import { DomainError } from '@kobato/server/infra/http/errors'
import { tryPasskeyAuthFinishRateLimit } from '@kobato/server/infra/rate-limit'

export async function signInWithPasskey(
  ctx: AuthFlowContext,
  input: { response: string; challenge: string },
  redirectTo: string,
): Promise<AuthFlowResult> {
  const { db, session, clientAddress, request } = ctx
  if (!isPasskeyEnabled(ctx.settings)) {
    return authFlowError('auth.passkey.error.disabled')
  }
  const rawChallenge = input.challenge.trim()
  if (!input.response.trim() || !rawChallenge) {
    return authFlowError('auth.passkey.error.responseMissing')
  }
  const response = parsePasskeyAuthenticationResponse(input.response)
  if (response === null) {
    return authFlowError('auth.passkey.error.responseInvalid')
  }
  const limit = await tryPasskeyAuthFinishRateLimit(clientAddress)
  if (limit.exceeded) {
    return authFlowError('auth.signin.error.tooFrequent')
  }
  try {
    const result = await verifyAuthenticationResponse(db, response, rawChallenge, ctx.settings)
    const established = await establishLoginSession(db, session, result.user, request, clientAddress, {
      authMethod: 'passkey',
      settings: ctx.settings,
    })
    return { type: 'redirect', to: redirectTo, setCookie: established.setCookie }
  } catch (err) {
    if (err instanceof DomainError && err.descriptor !== undefined) {
      return { type: 'error', message: err.message, descriptor: err.descriptor }
    }
    if (err instanceof Error) {
      return { type: 'error', message: err.message }
    }
    return authFlowError('auth.passkey.error.verifyFailed')
  }
}

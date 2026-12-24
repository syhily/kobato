import type { AuthFlowResult, SigninFlowContext } from '@kobato/server/domains/auth/services/shared'

import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { isPasskeyEnabled } from '@kobato/server/domains/auth/passkey/gate'
import { verifyAuthenticationResponse } from '@kobato/server/domains/auth/passkey/service'
import { establishLoginSession } from '@kobato/server/domains/auth/primitives'
import { authFlowError } from '@kobato/server/domains/auth/services/shared'
import { DomainError } from '@kobato/server/infra/http/errors'
import { tryPasskeyAuthFinishRateLimit } from '@kobato/server/infra/rate-limit'

export async function signInWithPasskey(
  ctx: SigninFlowContext,
  request: Request,
  formData: FormData,
  redirectTo: string,
): Promise<AuthFlowResult> {
  const { db, session, clientAddress } = ctx
  if (!isPasskeyEnabled()) {
    return authFlowError('auth.passkey.error.disabled')
  }
  const rawResponse = formData.get('passkey_response')
  const rawChallenge = formData.get('passkey_challenge')
  if (!rawResponse || typeof rawResponse !== 'string' || !rawChallenge || typeof rawChallenge !== 'string') {
    return authFlowError('auth.passkey.error.responseMissing')
  }
  let response: unknown
  try {
    response = JSON.parse(rawResponse)
  } catch {
    return authFlowError('auth.passkey.error.responseInvalid')
  }
  const limit = await tryPasskeyAuthFinishRateLimit(clientAddress)
  if (limit.exceeded) {
    return authFlowError('auth.signin.error.tooFrequent')
  }
  try {
    if (!isAuthenticationResponsePayload(response)) {
      return authFlowError('auth.passkey.error.responseInvalid')
    }
    const result = await verifyAuthenticationResponse(db, response, rawChallenge)
    const established = await establishLoginSession(db, session, result.user, request, clientAddress, {
      authMethod: 'passkey',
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

type AuthenticationPayload = Parameters<typeof verifyAuthenticationResponse>[1]

function isAuthenticationResponsePayload(value: unknown): value is AuthenticationPayload {
  return isRecord(value)
}

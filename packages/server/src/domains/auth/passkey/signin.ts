import type { AuthFlowContext, AuthFlowResult } from '@kobato/server/domains/auth/services/shared'

import { isPasskeyEnabled } from '@kobato/server/domains/auth/passkey/gate'
import { verifyAuthenticationResponse } from '@kobato/server/domains/auth/passkey/service'
import { establishLoginSession } from '@kobato/server/domains/auth/primitives'
import { authFlowError } from '@kobato/server/domains/auth/services/shared'
import { DomainError } from '@kobato/server/infra/http/errors'
import { tryPasskeyAuthFinishRateLimit } from '@kobato/server/infra/rate-limit'

export async function signInWithPasskey(
  ctx: AuthFlowContext,
  input: { response: string; challenge: string },
  redirectTo: string,
): Promise<AuthFlowResult> {
  const { db, session, clientAddress, request } = ctx
  if (!isPasskeyEnabled()) {
    return authFlowError('auth.passkey.error.disabled')
  }
  const rawChallenge = input.challenge.trim()
  if (!input.response.trim() || !rawChallenge) {
    return authFlowError('auth.passkey.error.responseMissing')
  }
  const response = parseAuthenticationResponse(input.response)
  if (response === null) {
    return authFlowError('auth.passkey.error.responseInvalid')
  }
  const limit = await tryPasskeyAuthFinishRateLimit(clientAddress)
  if (limit.exceeded) {
    return authFlowError('auth.signin.error.tooFrequent')
  }
  try {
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

import type { AuthenticationResponseJSON } from '@simplewebauthn/server'

export function parseAuthenticationResponse(raw: string): AuthenticationResponseJSON | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (
    typeof value !== 'object' ||
    value === null ||
    !('id' in value) ||
    !('rawId' in value) ||
    !('type' in value) ||
    !('response' in value) ||
    typeof value.id !== 'string' ||
    typeof value.rawId !== 'string' ||
    value.type !== 'public-key' ||
    typeof value.response !== 'object' ||
    value.response === null ||
    !('clientDataJSON' in value.response) ||
    !('authenticatorData' in value.response) ||
    !('signature' in value.response) ||
    typeof value.response.clientDataJSON !== 'string' ||
    typeof value.response.authenticatorData !== 'string' ||
    typeof value.response.signature !== 'string'
  ) {
    return null
  }
  const response: AuthenticationResponseJSON['response'] & { userHandle?: string } = {
    clientDataJSON: value.response.clientDataJSON,
    authenticatorData: value.response.authenticatorData,
    signature: value.response.signature,
  }
  if ('userHandle' in value.response && typeof value.response.userHandle === 'string') {
    response.userHandle = value.response.userHandle
  }
  return {
    id: value.id,
    rawId: value.rawId,
    type: 'public-key',
    response,
    clientExtensionResults: {},
  }
}

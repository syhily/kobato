import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { AuthFlowContext } from '@kobato/server/domains/auth/services/shared'

import { findUserByEmail } from '@kobato/db/sqlite/operations/identity/user'
import { isPasskeySigninUser } from '@kobato/server/domains/auth/passkey/gate'
import { sendMagicLink } from '@kobato/server/domains/auth/services/magic-link'
import { authFlowError, isMailLoginReady } from '@kobato/server/domains/auth/services/shared'
import { tryRateLimit, trySignInByEmailRateLimit } from '@kobato/server/infra/rate-limit'
import z from 'zod'

export type IdentifyResult =
  | { kind: 'passkey' }
  | { kind: 'password' }
  | { kind: 'magic-link-sent' }
  | { kind: 'error'; message: string; descriptor?: ErrorMessageDescriptor }

const emailSchema = z.email()

function identifyError(messageKey: Parameters<typeof authFlowError>[0]): IdentifyResult {
  const failure = authFlowError(messageKey)
  return {
    kind: 'error',
    message: failure.message,
    ...(failure.descriptor === undefined ? {} : { descriptor: failure.descriptor }),
  }
}

export async function handleIdentify(
  ctx: AuthFlowContext,
  rawEmail: string,
  redirectTo: string,
): Promise<IdentifyResult> {
  const { db, clientAddress } = ctx
  const email = rawEmail.trim()
  if (!z.validate(emailSchema, email)) {
    return identifyError('auth.signin.error.invalidEmail')
  }

  const [loginLimit, signInEmailLimit] = await Promise.all([
    tryRateLimit(clientAddress),
    trySignInByEmailRateLimit(email),
  ])
  if (loginLimit.exceeded || signInEmailLimit.exceeded) {
    return identifyError('auth.signin.error.tooManyAttempts')
  }

  const existingUser = await findUserByEmail(db, email)
  if (isPasskeySigninUser(existingUser)) {
    return { kind: 'passkey' }
  }

  const isMagicLinkUser =
    existingUser?.loginMethod === 'magic-link' && Boolean(existingUser.role) && !existingUser.deletedAt
  if (isMagicLinkUser && isMailLoginReady()) {
    const failure = await sendMagicLink(ctx, existingUser, redirectTo)
    if (failure) {
      return { kind: 'error', message: failure.descriptor.fallbackMessage, descriptor: failure.descriptor }
    }
    return { kind: 'magic-link-sent' }
  }

  if (existingUser === null) {
    return { kind: 'magic-link-sent' }
  }
  return { kind: 'password' }
}

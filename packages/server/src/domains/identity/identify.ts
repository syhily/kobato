import type { AuthIdentifyOutput } from '@kobato/api/contracts/account/auth'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { AuthFlowContext } from '@kobato/server/domains/identity/shared'

import { findUserByEmail } from '@kobato/db/sqlite/operations/identity/user'
import { sendMagicLink } from '@kobato/server/domains/identity/magic-link'
import { isPasskeySigninUser } from '@kobato/server/domains/identity/passkey/gate'
import { isMailLoginReady } from '@kobato/server/domains/identity/shared'
import { descriptorFor, englishTextFor } from '@kobato/server/infra/http/errors'
import { tryRateLimit, trySignInByEmailRateLimit } from '@kobato/server/infra/rate-limit'
import z from 'zod'

const emailSchema = z.email()

function identifyError(messageKey: UiMessageId): Extract<AuthIdentifyOutput, { kind: 'error' }> {
  const descriptor = descriptorFor(messageKey)
  return { kind: 'error', message: englishTextFor(descriptor), descriptor }
}

function magicLinkSentResult(): Extract<AuthIdentifyOutput, { kind: 'magic-link-sent' }> {
  const descriptor = descriptorFor('auth.signin.magicLinkSent')
  return { kind: 'magic-link-sent', message: englishTextFor(descriptor), descriptor }
}

export async function handleIdentify(
  ctx: AuthFlowContext,
  rawEmail: string,
  redirectTo: string,
): Promise<AuthIdentifyOutput> {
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
  if (isPasskeySigninUser(existingUser, ctx.settings)) {
    return { kind: 'passkey' }
  }

  const isMagicLinkUser =
    existingUser?.loginMethod === 'magic-link' && Boolean(existingUser.role) && !existingUser.deletedAt
  if (isMagicLinkUser && isMailLoginReady(ctx.settings)) {
    const failure = await sendMagicLink(ctx, existingUser, redirectTo)
    if (failure) {
      return { kind: 'error', message: englishTextFor(failure.descriptor), descriptor: failure.descriptor }
    }
    return magicLinkSentResult()
  }

  if (existingUser === null) {
    return magicLinkSentResult()
  }
  return { kind: 'password' }
}

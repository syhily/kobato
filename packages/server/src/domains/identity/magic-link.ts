import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'

import { findUserById } from '@kobato/db/sqlite/operations/identity/user'
import { recordAuditEvent } from '@kobato/server/domains/audit/service'
import { establishLoginSession } from '@kobato/server/domains/identity/primitives'
import { type AuthFlowContext, authFlowError, type AuthFlowResult } from '@kobato/server/domains/identity/shared'
import { consumeToken, issueSignInLinkToken } from '@kobato/server/domains/identity/verification-tokens'
import { resolveSiteOrigin } from '@kobato/server/domains/settings/service'
import { requireEmailEnv } from '@kobato/server/infra/email/env'
import { sendSignInLink } from '@kobato/server/infra/email/sender'
import { descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { tryOtpSendByEmailRateLimit, tryOtpSendRateLimit, tryRateLimit } from '@kobato/server/infra/rate-limit'

const log = getLogger('auth.magic-link')

export async function sendMagicLink(
  ctx: AuthFlowContext,
  dbUser: { id: number; name: string; email: string },
  redirectTo: string,
): Promise<{ descriptor: ErrorMessageDescriptor } | null> {
  const { db, clientAddress, request } = ctx
  const [ipLimit, emailLimit] = await Promise.all([
    tryOtpSendRateLimit(clientAddress),
    tryOtpSendByEmailRateLimit(dbUser.email),
  ])
  if (ipLimit.exceeded || emailLimit.exceeded) {
    return { descriptor: descriptorFor('auth.magicLink.error.sendTooFrequent') }
  }

  const { token } = issueSignInLinkToken(db, dbUser.id)
  const origin = resolveSiteOrigin(request, ctx.settings)
  const link = `${origin}/admin/signin?action=magiclink&token=${encodeURIComponent(token)}&redirect_to=${encodeURIComponent(redirectTo)}`

  try {
    const result = await sendSignInLink(requireEmailEnv(ctx.settings), dbUser, link)
    if (!result.ok) {
      return { descriptor: descriptorFor('auth.magicLink.error.sendFailed') }
    }
  } catch (error) {
    log.error('Magic-link send failed unexpectedly', { email: dbUser.email, error })
    return { descriptor: descriptorFor('auth.magicLink.error.sendFailed') }
  }

  recordAuditEvent({
    action: 'magic_link_sent',
    resourceType: 'user',
    resourceId: String(dbUser.id),
    actorId: dbUser.id,
    ipAddress: clientAddress,
    userAgent: request.headers.get('User-Agent'),
    details: { email: dbUser.email },
  })
  return null
}

export async function handleMagicLinkConsume(
  ctx: AuthFlowContext,
  rawToken: string,
  redirectTo: string,
): Promise<AuthFlowResult> {
  const { db, session, clientAddress, request } = ctx
  const token = rawToken.trim()
  if (!token) {
    return authFlowError('auth.magicLink.error.invalidLink')
  }

  const limit = await tryRateLimit(clientAddress)
  if (limit.exceeded) {
    return authFlowError('auth.signin.error.tooFrequent')
  }

  const result = await consumeToken(db, token, 'signin-link')
  if (result === null) {
    return authFlowError('auth.magicLink.error.invalidLink')
  }

  const dbUser = await findUserById(db, result.userId)
  if (!dbUser?.role || dbUser.deletedAt) {
    return authFlowError('auth.signin.error.accountCannotSignIn')
  }

  const established = await establishLoginSession(db, session, dbUser, request, clientAddress, {
    authMethod: 'magic-link',
    settings: ctx.settings,
  })
  return { type: 'redirect', to: redirectTo, setCookie: established.setCookie }
}

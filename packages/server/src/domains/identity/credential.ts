import type { AuthFlowContext, AuthFlowResult } from '@kobato/server/domains/identity/shared'

import { findUserByEmail, verifyUserPassword } from '@kobato/db/sqlite/operations/identity/user'
import { recordAuditEvent } from '@kobato/server/domains/audit/service'
import { sendOtpAndStageSession } from '@kobato/server/domains/identity/otp'
import { isPasskeySigninUser } from '@kobato/server/domains/identity/passkey/gate'
import { establishLoginSession } from '@kobato/server/domains/identity/primitives'
import { signInSchema } from '@kobato/server/domains/identity/schema'
import { authFlowError, isMailLoginReady } from '@kobato/server/domains/identity/shared'
import { tryRateLimit, trySignInByEmailRateLimit } from '@kobato/server/infra/rate-limit'

export async function handleCredentialLogin(
  ctx: AuthFlowContext,
  rawInput: { email: string; password: string },
  redirectTo: string,
): Promise<AuthFlowResult> {
  const { db, session, clientAddress, request } = ctx
  const parsed = signInSchema.safeParse({ email: rawInput.email, password: rawInput.password })
  if (!parsed.success) {
    return authFlowError('auth.signin.error.credentialsRequired')
  }
  const input = { email: parsed.data.email, password: rawInput.password }

  const [loginLimit, signInEmailLimit] = await Promise.all([
    tryRateLimit(clientAddress),
    trySignInByEmailRateLimit(input.email),
  ])
  if (loginLimit.exceeded || signInEmailLimit.exceeded) {
    return authFlowError('auth.signin.error.tooManyAttempts')
  }

  const existingUser = await findUserByEmail(db, input.email)
  if (isPasskeySigninUser(existingUser, ctx.settings)) {
    return authFlowError('auth.signin.error.passkeyRequired')
  }

  const dbUser = await verifyUserPassword(db, input.email, input.password)
  if (!dbUser?.role) {
    recordAuditEvent({
      action: 'credential_login_failed',
      resourceType: 'user',
      resourceId: dbUser ? String(dbUser.id) : null,
      ipAddress: clientAddress,
      userAgent: request.headers.get('User-Agent'),
      details: { email: input.email, reason: 'invalid_credentials' },
    })
    if (isMailLoginReady(ctx.settings)) {
      return {
        type: 'redirect',
        to: `/admin/signin?error=invalid_credentials&redirect_to=${encodeURIComponent(redirectTo)}`,
      }
    }
    return authFlowError('auth.signin.error.invalidCredentials')
  }

  if (isMailLoginReady(ctx.settings)) {
    return sendOtpAndStageSession(ctx, dbUser, redirectTo)
  }

  const established = await establishLoginSession(db, session, dbUser, request, clientAddress, {
    settings: ctx.settings,
  })
  return { type: 'redirect', to: redirectTo, setCookie: established.setCookie }
}

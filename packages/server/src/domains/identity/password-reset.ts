import type { Role } from '@kobato/api/floor/auth/roles'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { User } from '@kobato/db/sqlite/types'

import {
  MAX_PASSWORD_BYTES,
  MIN_PASSWORD_LENGTH,
  PASSWORD_COMPLEXITY_RE,
  passwordWithinBcryptLimit,
} from '@kobato/api/floor/auth/security'
import {
  findUserByEmail,
  findUserById,
  PASSWORD_HASH_ROUNDS,
  updateUserById,
} from '@kobato/db/sqlite/operations/identity/user'
import { revokeVerificationsFor } from '@kobato/db/sqlite/operations/identity/verification'
import { recordAuditEvent } from '@kobato/server/domains/audit/service'
import { deleteAllCredentials } from '@kobato/server/domains/identity/passkey/service'
import { establishLoginSession } from '@kobato/server/domains/identity/primitives'
import {
  authFlowError,
  authFlowSuccess,
  type AuthFlowResult,
  type AuthFlowContext,
} from '@kobato/server/domains/identity/shared'
import { consumeToken, issueResetToken } from '@kobato/server/domains/identity/verification-tokens'
import { resolveSiteOrigin } from '@kobato/server/domains/settings/service'
import { requireEmailEnv } from '@kobato/server/infra/email/env'
import { sendPasswordReset } from '@kobato/server/infra/email/sender'
import { getLogger } from '@kobato/server/infra/logger'
import { tryPasswordResetByEmailRateLimit, tryPasswordResetRateLimit } from '@kobato/server/infra/rate-limit'
import bcrypt from 'bcryptjs'

interface PasswordResetFlowDeps {
  hasApprovedComments(db: Database, userId: number): Promise<boolean>
}

async function issueTokenAndEmail(
  db: Database,
  user: User,
  actorRole: Role,
  clientAddress: string,
  request: Request,
  settings: BlogSettingsBundle | null,
): Promise<void> {
  const { token } = issueResetToken(db, user.id)
  const origin = resolveSiteOrigin(request, settings)
  const link = `${origin}/admin/signin?action=resetpassword&token=${encodeURIComponent(token)}`
  await sendPasswordReset(requireEmailEnv(settings), user, link)
  recordAuditEvent({
    action: 'password_reset_requested',
    resourceType: 'user',
    resourceId: String(user.id),
    actorId: user.id,
    actorRole,
    ipAddress: clientAddress,
    userAgent: request.headers.get('User-Agent'),
  })
}

export async function requestPasswordReset(
  ctx: AuthFlowContext,
  email: string,
  deps: PasswordResetFlowDeps,
): Promise<AuthFlowResult> {
  const { db, clientAddress, request } = ctx
  const emailStr = email.trim()
  const [ipLimit, emailLimit] = await Promise.all([
    tryPasswordResetRateLimit(clientAddress),
    emailStr ? tryPasswordResetByEmailRateLimit(emailStr) : Promise.resolve(null),
  ])
  if (ipLimit.exceeded || emailLimit?.exceeded) {
    return authFlowSuccess('auth.passwordReset.sent')
  }
  if (emailStr) {
    const u = await findUserByEmail(db, emailStr)
    if (u?.role && !u.deletedAt) {
      await issueTokenAndEmail(db, u, u.role, clientAddress, request, ctx.settings)
    } else if (u && !u.role && u.password === '' && !u.deletedAt) {
      if (await deps.hasApprovedComments(db, u.id)) {
        await updateUserById(db, u.id, { role: 'visitor' })
        await issueTokenAndEmail(db, u, 'visitor', clientAddress, request, ctx.settings)
      }
    }
  }
  return authFlowSuccess('auth.passwordReset.sent')
}

export async function resetPasswordWithToken(
  ctx: AuthFlowContext,
  input: { token: string; password: string; purpose: 'password-reset' | 'author-invite' },
  redirectTo: string,
): Promise<AuthFlowResult> {
  const { db, session, clientAddress, request } = ctx
  const rawTokenStr = input.token.trim()
  const newPasswordStr = input.password
  const purpose = input.purpose

  if (!newPasswordStr || newPasswordStr.length < MIN_PASSWORD_LENGTH) {
    return authFlowError('auth.passwordReset.error.passwordTooShort', { min: MIN_PASSWORD_LENGTH })
  }
  if (!passwordWithinBcryptLimit(newPasswordStr)) {
    return authFlowError('auth.passwordReset.error.passwordTooLong', { max: MAX_PASSWORD_BYTES })
  }
  if (!PASSWORD_COMPLEXITY_RE.test(newPasswordStr)) {
    return authFlowError('auth.passwordReset.error.passwordComplexity')
  }

  const result = await consumeToken(db, rawTokenStr, purpose)
  if (result === null) {
    return authFlowError('auth.signin.error.invalidToken')
  }

  const hashed = await bcrypt.hash(newPasswordStr, PASSWORD_HASH_ROUNDS)
  await updateUserById(db, result.userId, { password: hashed, loginMethod: 'password' })
  await Promise.all([
    revokeVerificationsFor(db, result.userId, 'password-reset'),
    revokeVerificationsFor(db, result.userId, 'signin-link'),
    revokeVerificationsFor(db, result.userId, 'signin-otp'),
  ])
  try {
    await deleteAllCredentials(db, result.userId)
  } catch (err) {
    // Best-effort: password login is already active; passkey cleanup failures surface for operators to retry.
    getLogger('auth.password-reset').warn('passkey cleanup after password reset failed', {
      userId: String(result.userId),
      err,
    })
  }

  const dbUser = await findUserById(db, result.userId)
  if (!dbUser?.role || dbUser.deletedAt) {
    return authFlowError('auth.signin.error.accountCannotSignIn')
  }
  const established = await establishLoginSession(db, session, dbUser, request, clientAddress, {
    revokeOtherSessions: true,
    settings: ctx.settings,
  })
  recordAuditEvent({
    action: 'password_reset_complete',
    resourceType: 'user',
    resourceId: String(dbUser.id),
    actorId: dbUser.id,
    actorRole: dbUser.role,
    ipAddress: clientAddress,
    userAgent: request.headers.get('User-Agent'),
  })
  return { type: 'redirect', to: redirectTo, setCookie: established.setCookie }
}

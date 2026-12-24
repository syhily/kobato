import { idFromString } from '@kobato/api/floor/utils/id'
import { accountSelfContract } from '@kobato/api/rpc/account/self'
import { findSafeUserById } from '@kobato/db/sqlite/operations/identity/user'
import { formatUaLabel } from '@kobato/server/domains/analytics/ua-parse'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { getAccountProfile, updateAccountPassword, updateAccountProfile } from '@kobato/server/domains/identity/account'
import { isPasskeyEnabled } from '@kobato/server/domains/identity/passkey/gate'
import {
  deleteCredential,
  generateRegistrationOptions,
  listCredentials,
  setLoginMethod,
  verifyRegistrationResponse,
} from '@kobato/server/domains/identity/passkey/service'
import { toActor } from '@kobato/server/domains/identity/service'
import { revokeOwnSessionWithGuard } from '@kobato/server/domains/identity/session-guard'
import { listSessionsByUser } from '@kobato/server/domains/identity/sessions'
import { isMailLoginReady } from '@kobato/server/domains/identity/shared'
import { implementForAccess, passkeyGuard } from '@kobato/server/http/orpc-base'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import {
  tryPasskeyDeleteRateLimit,
  tryPasskeyRegisterBeginRateLimit,
  tryPasskeyRegisterFinishRateLimit,
  tryPasskeySetForceRateLimit,
  tryRateLimit,
} from '@kobato/server/infra/rate-limit'

const impl = implementForAccess(accountSelfContract, 'authenticated')

const profile = impl.profile.handler(async ({ context }) => {
  const { db, viewer } = context
  const user = await getAccountProfile(db, idFromString(viewer.id))
  return { user, passkeyEnabled: isPasskeyEnabled(context.settings), mailReady: isMailLoginReady(context.settings) }
})

const sessions = impl.sessions.handler(async ({ context }) => {
  const rows = await listSessionsByUser(context.db, idFromString(context.viewer.id))
  const translator = createServerTranslator(context.localization.locale)
  return rows.map((row) => ({
    sid: row.sid,
    userId: row.userId,
    label: formatUaLabel(row.userAgent, row.platformHint, translator.format('auth.sessions.unknownDevice')),
    ip: row.ip,
    loginAt: row.loginAt,
    lastActiveAt: row.lastActiveAt,
    expiresAt: row.expiresAt,
    isCurrent: row.sid === context.session.id,
  }))
})

const updateProfile = impl.updateProfile.handler(async ({ input, context }) => {
  const { viewer, db } = context
  const updated = await updateAccountProfile(db, idFromString(viewer.id), input, viewer.role)
  return {
    user: {
      id: String(updated.id),
      name: updated.name,
      email: updated.email,
      link: updated.link,
      badgeName: updated.badgeName,
      badgeColor: updated.badgeColor,
      badgeTextColor: updated.badgeTextColor,
      role: updated.role,
      emailVerified: updated.emailVerified,
    },
  }
})

const updatePassword = impl.updatePassword.handler(async ({ input, context }) => {
  const { viewer, session, db, clientAddress } = context

  const limit = await tryRateLimit(clientAddress)
  if (limit.exceeded) {
    throw new DomainError('TOO_MANY_REQUESTS', descriptorFor('auth.signin.error.tooFrequent'))
  }

  await updateAccountPassword(db, idFromString(viewer.id), input.oldPassword, input.newPassword, session.id)
  recordAuditEventFromContext(context, {
    action: 'password_changed',
    resourceType: 'user',
    resourceId: viewer.id,
  })
  return { success: true }
})

const revokeSession = impl.revokeSession.handler(async ({ input, context }) => {
  const { viewer, session, db } = context
  const currentSession = input.id === session.id
  const { targetUserId } = await revokeOwnSessionWithGuard(db, input.id, toActor(viewer))
  if (targetUserId !== null) {
    recordAuditEventFromContext(context, {
      action: 'session_revoked',
      resourceType: 'session',
      resourceId: input.id,
      details: { currentSession, targetUserId: String(targetUserId) },
    })
  }
  return { success: true, currentSession }
})

const passkeyList = impl.passkeyList.use(passkeyGuard).handler(async ({ context }) => {
  const { db, viewer } = context
  const credentials = await listCredentials(db, idFromString(viewer.id))
  return {
    credentials: credentials.map((c) => ({
      id: c.id,
      deviceName: c.deviceName,
      createdAt: c.createdAt.toISOString(),
      backedUp: c.backedUp,
    })),
  }
})

const passkeyRegisterBegin = impl.passkeyRegisterBegin.use(passkeyGuard).handler(async ({ input, context }) => {
  const { db, viewer, clientAddress } = context
  const limit = await tryPasskeyRegisterBeginRateLimit(clientAddress)
  if (limit.exceeded) {
    throw new DomainError('TOO_MANY_REQUESTS', descriptorFor('auth.signin.error.tooFrequent'))
  }
  const dbUser = await findSafeUserById(db, idFromString(viewer.id))
  if (!dbUser) {
    throw new DomainError('NOT_FOUND', descriptorFor('account.error.userNotFound'))
  }
  const { options } = await generateRegistrationOptions(db, dbUser, input.deviceName, context.settings)
  return { options }
})

const passkeyRegisterFinish = impl.passkeyRegisterFinish.use(passkeyGuard).handler(async ({ input, context }) => {
  const { db, viewer, clientAddress } = context
  const limit = await tryPasskeyRegisterFinishRateLimit(clientAddress)
  if (limit.exceeded) {
    throw new DomainError('TOO_MANY_REQUESTS', descriptorFor('auth.signin.error.tooFrequent'))
  }
  const dbUser = await findSafeUserById(db, idFromString(viewer.id))
  if (!dbUser) {
    throw new DomainError('NOT_FOUND', descriptorFor('account.error.userNotFound'))
  }
  await verifyRegistrationResponse(
    db,
    dbUser,
    {
      response: input.response,
      deviceName: input.deviceName,
      challenge: input.challenge,
    },
    context.settings,
  )
  recordAuditEventFromContext(context, {
    action: 'passkey_registered',
    resourceType: 'user',
    resourceId: viewer.id,
  })
  return { success: true }
})

const passkeyDelete = impl.passkeyDelete.use(passkeyGuard).handler(async ({ input, context }) => {
  const { db, viewer, clientAddress } = context
  const limit = await tryPasskeyDeleteRateLimit(clientAddress)
  if (limit.exceeded) {
    throw new DomainError('TOO_MANY_REQUESTS', descriptorFor('auth.signin.error.tooFrequent'))
  }
  const userId = idFromString(viewer.id)
  const ok = await deleteCredential(db, input.credentialId, userId)
  if (!ok) {
    throw new DomainError('NOT_FOUND', descriptorFor('account.error.credentialNotFound'))
  }
  recordAuditEventFromContext(context, {
    action: 'passkey_deleted',
    resourceType: 'user',
    resourceId: viewer.id,
  })
  return { success: true }
})

const setLoginMethodProc = impl.setLoginMethod.handler(async ({ input, context }) => {
  const { db, viewer, clientAddress } = context
  const limit = await tryPasskeySetForceRateLimit(clientAddress)
  if (limit.exceeded) {
    throw new DomainError('TOO_MANY_REQUESTS', descriptorFor('auth.signin.error.tooFrequent'))
  }
  if (input.method === 'passkey' && !isPasskeyEnabled(context.settings)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('auth.passkey.error.disabled'))
  }
  if (input.method === 'magic-link' && !isMailLoginReady(context.settings)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('account.error.mailNotConfigured'))
  }
  await setLoginMethod(db, idFromString(viewer.id), input.method)
  recordAuditEventFromContext(context, {
    action: 'login_method_changed',
    resourceType: 'user',
    resourceId: viewer.id,
    details: { method: input.method },
  })
  return { success: true }
})

export const accountRouter = impl.router({
  profile,
  sessions,
  updateProfile,
  updatePassword,
  revokeSession,
  passkeyList,
  passkeyRegisterBegin,
  passkeyRegisterFinish,
  passkeyDelete,
  setLoginMethod: setLoginMethodProc,
})

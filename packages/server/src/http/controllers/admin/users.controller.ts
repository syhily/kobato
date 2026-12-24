import type { InviteAuthorResult } from '@kobato/server/domains/identity/users-admin'

import { splitMergePatch } from '@kobato/api/contracts/primitives'
import { idFromString } from '@kobato/api/floor/utils/id'
import { adminUsersContract } from '@kobato/api/rpc/admin/users'
import { countUsers } from '@kobato/db/sqlite/operations/identity/user'
import { formatUaLabel } from '@kobato/server/domains/analytics/ua-parse'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import {
  bulkApproveCommentsByUser,
  bulkDeleteCommentsByUser,
} from '@kobato/server/domains/engagement/comments/moderate'
import { isPasskeyEnabled } from '@kobato/server/domains/identity/passkey/gate'
import { deleteAllCredentials } from '@kobato/server/domains/identity/passkey/service'
import { toActor } from '@kobato/server/domains/identity/service'
import { revokeAllSessionsWithGuard, revokeSessionWithGuard } from '@kobato/server/domains/identity/session-guard'
import { listAllSessions } from '@kobato/server/domains/identity/sessions'
import {
  fetchAdminUserDto,
  listUsersForAdmin,
  restoreUser,
  softDeleteUserWithGuard,
  toAdminUserDto,
  updateUser,
  inviteAuthorWithRollback,
  muteUser,
  sendPasswordResetToUser,
  updateUserRoleWithGuard,
} from '@kobato/server/domains/identity/users-admin'
import { resolveSiteOrigin } from '@kobato/server/domains/settings/service'
import { implementForAccess, localizedOrpcError, passkeyGuard } from '@kobato/server/http/orpc-base'
import { descriptorFor, DomainError } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { tryInviteByEmailRateLimit, tryInviteRateLimit } from '@kobato/server/infra/rate-limit'

const impl = implementForAccess(adminUsersContract, 'admin')

// CRUD

const count = impl.count.handler(({ context }) => countUsers(context.db))

const passkeyFlag = impl.passkeyFlag.handler(({ context }) => isPasskeyEnabled(context.settings))

const list = impl.list.handler(async ({ input, context }) => {
  const result = await listUsersForAdmin(
    context.db,
    input.offset,
    input.limit,
    {
      q: input.q,
      role: input.role,
      includeDeleted: input.includeDeleted,
      hasPosts: input.hasPosts,
      hasPages: input.hasPages,
    },
    input.sortBy,
  )
  return { users: result.users.map(toAdminUserDto), total: result.total, hasMore: result.hasMore }
})

const get = impl.get.handler(async ({ input, context }) => {
  const user = await fetchAdminUserDto(context.db, idFromString(input.id))
  if (!user) {
    throw localizedOrpcError(context, 'NOT_FOUND', 'users.error.notFound')
  }
  return { user }
})

const update = impl.update.handler(async ({ input, context }) => {
  const { id, patch } = splitMergePatch(input)
  await updateUser(context.db, idFromString(id), patch)
  recordAuditEventFromContext(context, {
    action: 'user_updated',
    resourceType: 'user',
    resourceId: id,
    details: { fields: Object.keys(patch) },
  })
  return { success: true }
})

const softDelete = impl.softDelete.handler(async ({ input, context }) => {
  const result = await softDeleteUserWithGuard(context.db, idFromString(input.id), context.viewer.id)
  recordAuditEventFromContext(context, {
    action: 'user_soft_deleted',
    resourceType: 'user',
    resourceId: input.id,
    details: { previousRole: result.previousRole },
  })
})

const restore = impl.restore.handler(async ({ input, context }) => {
  await restoreUser(context.db, idFromString(input.id))
  recordAuditEventFromContext(context, {
    action: 'user_restored',
    resourceType: 'user',
    resourceId: input.id,
  })
  return { success: true }
})

// Administration

const mute = impl.mute.handler(async ({ input, context }) => {
  const dto = await muteUser(context.db, idFromString(input.id), input.muted)
  recordAuditEventFromContext(context, {
    action: input.muted ? 'user_muted' : 'user_unmuted',
    resourceType: 'user',
    resourceId: input.id,
  })
  return { user: dto }
})

const updateRole = impl.updateRole.handler(async ({ input, context }) => {
  const targetId = idFromString(input.id)
  const updated = await updateUserRoleWithGuard(context.db, targetId, input.role, context.viewer.id)
  recordAuditEventFromContext(context, {
    action: 'user_role_changed',
    resourceType: 'user',
    resourceId: input.id,
    details: { from: updated.previousRole, to: input.role },
  })
  const dto = await fetchAdminUserDto(context.db, targetId)
  return { user: dto }
})

const inviteAuthor = impl.inviteAuthor.handler(async ({ input, context }) => {
  const [ipLimit, emailLimit] = await Promise.all([
    tryInviteRateLimit(context.clientAddress),
    tryInviteByEmailRateLimit(idFromString(context.viewer.id), input.email),
  ])
  if (ipLimit.exceeded || emailLimit.exceeded) {
    throw localizedOrpcError(context, 'TOO_MANY_REQUESTS', 'users.error.inviteTooFrequent')
  }

  const origin = resolveSiteOrigin(context.request, context.settings)
  const inviterName =
    context.viewer.name ??
    createServerTranslator(context.localization.locale).format('email.authorInvite.defaultInviter')

  let result: InviteAuthorResult
  try {
    result = await inviteAuthorWithRollback(
      context.db,
      input.name,
      input.email,
      origin,
      inviterName,
      context.viewer.email,
    )
  } catch (err) {
    if (err instanceof DomainError && err.descriptor.messageKey === 'users.error.mailFailedRolledBack') {
      const params = err.descriptor.params ?? {}
      recordAuditEventFromContext(context, {
        action: 'author_invite_rolled_back',
        resourceType: 'user',
        resourceId: String(params.userId ?? ''),
        details: { email: input.email, reason: params.reason, message: params.message },
      })
      throw new DomainError(err.code, descriptorFor(err.descriptor.messageKey), err.issues, err.retryable)
    }
    throw err
  }

  recordAuditEventFromContext(context, {
    action: 'author_invited',
    resourceType: 'user',
    resourceId: String(result.userId),
    details: { email: input.email },
  })
  return { success: true }
})

const sendPasswordReset = impl.sendPasswordReset.handler(async ({ input, context }) => {
  const user = await sendPasswordResetToUser(
    context.db,
    input.email,
    resolveSiteOrigin(context.request, context.settings),
  )

  recordAuditEventFromContext(context, {
    action: 'password_reset_sent',
    resourceType: 'user',
    resourceId: String(user.userId),
  })
  return { success: true }
})

const clearPasskeys = impl.clearPasskeys.use(passkeyGuard).handler(async ({ input, context }) => {
  const targetId = idFromString(input.id)
  await deleteAllCredentials(context.db, targetId)
  const dto = await fetchAdminUserDto(context.db, targetId)
  if (!dto) {
    throw localizedOrpcError(context, 'NOT_FOUND', 'users.error.notFound')
  }
  recordAuditEventFromContext(context, {
    action: 'passkeys_cleared',
    resourceType: 'user',
    resourceId: input.id,
  })
  return { user: dto }
})

// Sessions and bulk comment actions

const listSessions = impl.listSessions.handler(async ({ context }) => {
  const rows = await listAllSessions(context.db)
  const translator = createServerTranslator(context.localization.locale)
  return rows.map((row) => ({
    sid: row.sid,
    userId: row.userId,
    label: formatUaLabel(row.userAgent, row.platformHint, translator.format('auth.sessions.unknownDevice')),
    ip: row.ip,
    loginAt: row.loginAt,
    lastActiveAt: row.lastActiveAt,
    expiresAt: row.expiresAt,
    userName: row.userName === '' ? translator.format('auth.sessions.deletedUser') : row.userName,
    userEmail: row.userEmail,
    userRole: row.userRole,
    isCurrent: row.sid === context.session.id,
  }))
})

const revokeSession = impl.revokeSession.handler(async ({ input, context }) => {
  const currentSession = input.sessionId === context.session.id
  const result = await revokeSessionWithGuard(context.db, input.sessionId, toActor(context.viewer))
  recordAuditEventFromContext(context, {
    action: 'session_revoked',
    resourceType: 'session',
    resourceId: input.sessionId,
    details: { targetUserId: result.targetUserId ? String(result.targetUserId) : null, selfRevoke: currentSession },
  })
  return { success: true, currentSession }
})

const revokeAllSessions = impl.revokeAllSessions.handler(async ({ input, context }) => {
  let targetId: number
  try {
    targetId = idFromString(input.userId)
  } catch {
    throw localizedOrpcError(context, 'BAD_REQUEST', 'account.error.invalidUserId')
  }
  await revokeAllSessionsWithGuard(context.db, targetId, toActor(context.viewer))
  recordAuditEventFromContext(context, {
    action: 'session_revoked',
    resourceType: 'session',
    resourceId: input.userId,
  })
  return { success: true }
})

const bulkApproveComments = impl.bulkApproveComments.handler(async ({ input, context }) => {
  const result = await bulkApproveCommentsByUser(context.db, idFromString(input.userId))
  recordAuditEventFromContext(context, {
    action: 'comments_bulk_approved',
    resourceType: 'comment',
    resourceId: input.userId,
    details: { count: result.approved },
  })
  return result
})

const bulkDeleteComments = impl.bulkDeleteComments.handler(async ({ input, context }) => {
  const result = await bulkDeleteCommentsByUser(context.db, idFromString(input.userId))
  recordAuditEventFromContext(context, {
    action: 'comments_bulk_deleted',
    resourceType: 'comment',
    resourceId: input.userId,
    details: { count: result.deleted },
  })
  return result
})

export const adminUsersRouter = impl.router({
  count,
  passkeyFlag,
  list,
  get,
  update,
  softDelete,
  restore,
  mute,
  updateRole,
  inviteAuthor,
  sendPasswordReset,
  clearPasskeys,
  listSessions,
  revokeSession,
  revokeAllSessions,
  bulkApproveComments,
  bulkDeleteComments,
})

import type { AdminUserDto } from '@kobato/api/contracts/admin/users'
import type { Database } from '@kobato/db/sqlite/database'
import type { User } from '@kobato/db/sqlite/types'
import type { Actor } from '@kobato/server/domains/identity/types'
import type { EmailEnv } from '@kobato/server/infra/email/env'

import { hasMoreAfterOffset } from '@kobato/api/floor/catalog/listing'
import { deleteSessionsOfUser } from '@kobato/db/sqlite/operations/identity/session'
import {
  findUserByEmail,
  restoreUserById,
  setUserMuted,
  softDeleteUserById,
  updateUserById,
  type UserUpdate,
} from '@kobato/db/sqlite/operations/identity/user'
import {
  type AdminUserRow,
  type AdminUsersListFilters,
  type AdminUsersSortOrder,
  countAdminUsers,
  findAdminUserById,
  listAdminUsers,
} from '@kobato/db/sqlite/operations/identity/user-admin'
import {
  changeUserRoleGuarded,
  inviteAuthorWithVerification,
  softDeleteUserGuarded,
} from '@kobato/db/sqlite/operations/identity/user-workflow'
import { issueResetToken, mintSetupTokenValues } from '@kobato/server/domains/identity/verification-tokens'
import { sendAuthorInvite, sendPasswordReset } from '@kobato/server/infra/email/sender'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { RateLimiterRegistry } from '@kobato/server/infra/rate-limit'

const log = getLogger('users.admin')

export function toAdminUserDto(row: AdminUserRow): AdminUserDto {
  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    link: row.link,
    badgeName: row.badgeName,
    badgeColor: row.badgeColor,
    badgeTextColor: row.badgeTextColor,
    role: row.role,
    isMuted: row.isMuted,
    emailVerified: row.emailVerified,
    createdAt: row.createdAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    commentCount: row.commentCount,
    pendingCount: row.pendingCount,
    lastCommentAt: row.lastCommentAt ? row.lastCommentAt.toISOString() : null,
    passkeyCount: row.passkeyCount,
    loginMethod: row.loginMethod,
  }
}

export async function fetchAdminUserDto(db: Database, id: number): Promise<AdminUserDto | null> {
  const row = await findAdminUserById(db, id)
  return row ? toAdminUserDto(row) : null
}

export async function muteUser(db: Database, id: number, muted: boolean): Promise<AdminUserDto> {
  const updated = await setUserMuted(db, id, muted)
  if (!updated) {
    throw new DomainError('NOT_FOUND', descriptorFor('users.error.muteTargetNotFound'))
  }
  const dto = await fetchAdminUserDto(db, updated.id)
  if (!dto) {
    throw new DomainError('NOT_FOUND', descriptorFor('users.error.notFound'))
  }
  return dto
}

export async function updateUser(db: Database, id: number, patch: UserUpdate): Promise<User> {
  const updated = await updateUserById(db, id, patch)
  if (!updated) {
    throw new DomainError('NOT_FOUND', descriptorFor('users.error.notFound'))
  }
  return updated
}

export async function restoreUser(db: Database, id: number): Promise<void> {
  const restored = await restoreUserById(db, id)
  if (!restored) {
    throw new DomainError('NOT_FOUND', descriptorFor('users.error.notFound'))
  }
}

interface ListAdminUsersResult {
  users: AdminUserRow[]
  total: number
  hasMore: boolean
}

export async function listUsersForAdmin(
  db: Database,
  offset: number,
  limit: number,
  filters: AdminUsersListFilters,
  sortBy: AdminUsersSortOrder = 'recent',
): Promise<ListAdminUsersResult> {
  const [total, users] = await Promise.all([
    countAdminUsers(db, filters),
    listAdminUsers(db, offset, limit, filters, sortBy),
  ])
  return { users, total, hasMore: hasMoreAfterOffset(offset, users.length, total) }
}

interface RoleUpdateResult {
  user: User
  previousRole: User['role']
}

export async function updateUserRoleWithGuard(
  db: Database,
  targetId: number,
  newRole: 'admin' | 'author' | 'visitor' | null,
  actor: Actor,
): Promise<RoleUpdateResult> {
  if (actor.id === targetId) {
    throw new DomainError('FORBIDDEN', descriptorFor('users.error.cannotChangeOwnRole'))
  }
  const outcome = changeUserRoleGuarded(db, targetId, newRole)
  if (outcome.outcome === 'not-found') {
    throw new DomainError('NOT_FOUND', descriptorFor('users.error.notFound'))
  }
  if (outcome.outcome === 'sole-admin') {
    throw new DomainError('CONFLICT', descriptorFor('users.error.cannotDemoteSoleAdmin'))
  }
  await deleteSessionsOfUser(db, targetId)
  return { user: outcome.user, previousRole: outcome.previousRole }
}

export interface InviteAuthorResult {
  success: true
  userId: number
}

export async function inviteAuthorWithRollback(
  db: Database,
  name: string,
  email: string,
  origin: string,
  inviterName: string,
  env: EmailEnv,
  inviterEmail?: string,
): Promise<InviteAuthorResult> {
  const existing = await findUserByEmail(db, email)
  if (existing !== null) {
    throw new DomainError('CONFLICT', descriptorFor('users.error.emailTaken'))
  }

  const verification = mintSetupTokenValues()
  const invited = inviteAuthorWithVerification(db, { name, email, verification })
  if (invited === null) {
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('users.error.createAuthorFailed'))
  }
  const { user } = invited

  const link = `${origin}/admin/signin?action=accept-invite&token=${encodeURIComponent(verification.raw)}`
  const sendResult = await sendAuthorInvite(env, user, link, inviterName, inviterEmail)
  if (!sendResult.ok) {
    try {
      softDeleteUserById(db, user.id)
    } catch (cleanupErr) {
      log.error('author invite cleanup failed — orphaned user row', {
        userId: String(user.id),
        email,
        cleanupErr,
      })
      throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('users.error.mailFailedCleanupFailed'))
    }
    log.error('author invite email failed — user soft-deleted', {
      email,
      reason: sendResult.reason,
      message: sendResult.message,
    })
    throw new DomainError(
      'INTERNAL_SERVER_ERROR',
      descriptorFor('users.error.mailFailedRolledBack', {
        userId: String(user.id),
        email,
        reason: sendResult.reason,
        message: sendResult.message,
      }),
    )
  }

  return { success: true, userId: user.id }
}

export async function sendPasswordResetToUser(
  db: Database,
  email: string,
  origin: string,
  env: EmailEnv,
  rateLimits: RateLimiterRegistry,
): Promise<{ userId: number }> {
  const user = await findUserByEmail(db, email)
  if (!user || user.deletedAt) {
    throw new DomainError('NOT_FOUND', descriptorFor('users.error.notFound'))
  }
  const limit = await rateLimits.tryPasswordResetByTarget(user.id)
  if (limit.exceeded) {
    throw new DomainError('TOO_MANY_REQUESTS', descriptorFor('users.error.resetMailTooFrequent'))
  }
  const { token } = issueResetToken(db, user.id)
  const link = `${origin}/admin/signin?action=resetpassword&token=${encodeURIComponent(token)}`
  await sendPasswordReset(env, user, link)
  return { userId: user.id }
}

export async function softDeleteUserWithGuard(
  db: Database,
  targetId: number,
  actor: Actor,
): Promise<{ previousRole: 'admin' | 'author' | 'visitor' | null }> {
  if (actor.id === targetId) {
    throw new DomainError('FORBIDDEN', descriptorFor('users.error.cannotDeleteSelf'))
  }
  const outcome = softDeleteUserGuarded(db, targetId)
  if (outcome.outcome === 'not-found') {
    throw new DomainError('NOT_FOUND', descriptorFor('users.error.notFound'))
  }
  if (outcome.outcome === 'sole-admin') {
    throw new DomainError('CONFLICT', descriptorFor('users.error.cannotDeleteSoleAdmin'))
  }
  await deleteSessionsOfUser(db, targetId)
  return { previousRole: outcome.previousRole }
}

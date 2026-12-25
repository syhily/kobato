import type { AccountProfile } from '@kobato/api/contracts/account/self'
import type { Database } from '@kobato/db/sqlite/database'
import type { Actor } from '@kobato/server/domains/identity/types'

import { deleteSessionsOfUser } from '@kobato/db/sqlite/operations/identity/session'
import { findUserById, PASSWORD_HASH_ROUNDS, updateUserById } from '@kobato/db/sqlite/operations/identity/user'
import { revokeVerificationsFor } from '@kobato/db/sqlite/operations/identity/verification'
import { deleteAllCredentials } from '@kobato/server/domains/identity/passkey/service'
import { canSetBadge } from '@kobato/server/domains/identity/types'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import bcrypt from 'bcryptjs'

interface AccountProfileInput {
  name?: string
  link?: string | null
  badgeName?: string | null
  badgeColor?: string | null
  badgeTextColor?: string | null
  receiveEmail?: boolean
}

export async function getAccountProfile(db: Database, userId: number): Promise<AccountProfile> {
  const dbUser = await findUserById(db, userId)
  return {
    id: String(userId),
    name: dbUser?.name ?? '',
    email: dbUser?.email ?? '',
    link: dbUser?.link ?? '',
    role: dbUser?.role ?? null,
    badgeName: dbUser?.badgeName ?? '',
    badgeColor: dbUser?.badgeColor ?? '',
    createdAt: dbUser?.createdAt ? dbUser.createdAt.toISOString() : null,
    lastIp: dbUser?.lastIp ?? null,
    lastUa: dbUser?.lastUa ?? null,
    loginMethod: dbUser?.loginMethod ?? 'password',
  }
}

async function requireActiveAccountUser(db: Database, userId: number) {
  const dbUser = await findUserById(db, userId)
  if (!dbUser || dbUser.deletedAt) {
    throw new DomainError('NOT_FOUND', descriptorFor('account.error.userNotFound'))
  }
  return dbUser
}

export async function updateAccountProfile(db: Database, actor: Actor, input: AccountProfileInput) {
  const dbUser = await requireActiveAccountUser(db, actor.id)

  const patch: Parameters<typeof updateUserById>[2] = {}
  if (input.name !== undefined) {
    patch.name = input.name
  }
  if (input.link !== undefined) {
    patch.link = input.link
  }
  if (input.receiveEmail !== undefined) {
    patch.receiveEmail = input.receiveEmail
  }
  if (canSetBadge(actor)) {
    if (input.badgeName !== undefined) {
      patch.badgeName = input.badgeName
    }
    if (input.badgeColor !== undefined) {
      patch.badgeColor = input.badgeColor
    }
    if (input.badgeTextColor !== undefined) {
      patch.badgeTextColor = input.badgeTextColor
    }
  }

  if (Object.keys(patch).length === 0) {
    return dbUser
  }

  const updated = await updateUserById(db, actor.id, patch)
  if (!updated) {
    throw new DomainError('NOT_FOUND', descriptorFor('account.error.userNotFound'))
  }
  return updated
}

export async function updateAccountPassword(
  db: Database,
  actor: Actor,
  oldPassword: string,
  newPassword: string,
  currentSessionId?: string,
) {
  const dbUser = await requireActiveAccountUser(db, actor.id)
  const ok = await bcrypt.compare(oldPassword, dbUser.password)
  if (!ok) {
    throw new DomainError('FORBIDDEN', descriptorFor('account.error.passwordWrong'))
  }
  const hashed = await bcrypt.hash(newPassword, PASSWORD_HASH_ROUNDS)
  await updateUserById(db, dbUser.id, { password: hashed, loginMethod: 'password' })
  await deleteAllCredentials(db, dbUser.id)
  await deleteSessionsOfUser(db, dbUser.id, currentSessionId)
  await Promise.all([
    revokeVerificationsFor(db, dbUser.id, 'password-reset'),
    revokeVerificationsFor(db, dbUser.id, 'signin-link'),
    revokeVerificationsFor(db, dbUser.id, 'signin-otp'),
  ])
}

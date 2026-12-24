import type { Database } from '@kobato/db/sqlite/database'
import type { Actor } from '@kobato/server/domains/identity/service'

import { deleteSessionsOfUser, revokeSessionById } from '@kobato/db/sqlite/operations/identity/session'
import { findSafeUserById } from '@kobato/db/sqlite/operations/identity/user'
import { findSessionMeta } from '@kobato/server/domains/identity/sessions'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

export interface SessionRevocation {
  targetUserId: number | null
}

export async function revokeOwnSessionWithGuard(
  db: Database,
  sessionId: string,
  actor: Actor,
): Promise<SessionRevocation> {
  const meta = await findSessionMeta(db, sessionId)
  if (meta === null) {
    return { targetUserId: null }
  }
  if (meta.userId !== actor.id) {
    throw new DomainError('FORBIDDEN', descriptorFor('auth.sessions.error.forbidden'))
  }
  await revokeSessionById(db, sessionId, meta.userId)
  return { targetUserId: meta.userId }
}

export async function revokeSessionWithGuard(
  db: Database,
  sessionId: string,
  actor: Actor,
): Promise<SessionRevocation> {
  const meta = await findSessionMeta(db, sessionId)
  if (meta === null) {
    return { targetUserId: null }
  }
  if (actor.role === 'admin' && meta.userId !== actor.id) {
    const targetUser = await findSafeUserById(db, meta.userId)
    if (targetUser && !targetUser.deletedAt && targetUser.role === 'admin') {
      throw new DomainError('FORBIDDEN', descriptorFor('auth.sessions.error.forbiddenRevoke'))
    }
  }
  await revokeSessionById(db, sessionId, meta.userId)
  return { targetUserId: meta.userId }
}

export async function revokeAllSessionsWithGuard(db: Database, targetUserId: number, actor: Actor): Promise<void> {
  const targetUser = await findSafeUserById(db, targetUserId)
  if (targetUser?.role === 'admin' && targetUserId !== actor.id) {
    throw new DomainError('FORBIDDEN', descriptorFor('auth.sessions.error.forbiddenRevokeAll'))
  }
  await deleteSessionsOfUser(db, targetUserId)
}

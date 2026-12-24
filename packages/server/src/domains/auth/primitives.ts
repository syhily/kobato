import type { Role } from '@kobato/api/floor/auth/roles'
import type { Database } from '@kobato/db/sqlite/database'
import type { SafeUser } from '@kobato/db/sqlite/operations/identity/user'

import { idFromString } from '@kobato/api/floor/utils/id'
import { deleteSessionsOfUser as revokeAllSessionsOfUser } from '@kobato/db/sqlite/operations/identity/session'
import { findUserById, updateLastLogin } from '@kobato/db/sqlite/operations/identity/user'
import { recordAuditEvent } from '@kobato/server/domains/audit/services/record'
import { recordSessionActivity, recordSessionLogin } from '@kobato/server/domains/auth/services/sessions'
import {
  type BlogSession,
  buildSessionWithSid,
  commitSessionWithMaxAge,
  destroySession,
  getRequestSession,
  resolveSessionMaxAge,
  type SessionUser,
} from '@kobato/server/domains/auth/session-storage'
import { DomainError } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'

export interface SessionContext {
  session: BlogSession
  user: SessionUser | undefined
}

export interface EstablishLoginOptions {
  revokeOtherSessions?: boolean
  authMethod?: string
}

export interface EstablishedLoginSession {
  sid: string
  setCookie: string
}

export async function establishLoginSession(
  db: Database,
  session: BlogSession,
  dbUser: SafeUser,
  request: Request,
  clientAddress: string,
  options: EstablishLoginOptions = {},
): Promise<EstablishedLoginSession> {
  if (!dbUser.role) {
    getLogger('auth').error('establishLoginSession called for user without role', {
      userId: String(dbUser.id),
      email: dbUser.email,
    })
    throw new DomainError('INTERNAL_SERVER_ERROR')
  }
  if (options.revokeOtherSessions) {
    await revokeAllSessionsOfUser(db, dbUser.id)
  }
  if (session.id) {
    await destroySession(session)
  }
  const sid = crypto.randomUUID()
  const userData: SessionUser = {
    id: `${dbUser.id}`,
    name: dbUser.name,
    email: dbUser.email,
    website: dbUser.link,
    role: dbUser.role,
  }
  const absoluteExpiry = Date.now() + resolveSessionMaxAge() * 1000
  const newSession = buildSessionWithSid(sid, { user: userData, absoluteExpiry })
  const setCookie = await commitSessionWithMaxAge(newSession)
  const userAgent = request.headers.get('User-Agent')
  const platformHint = request.headers.get('Sec-CH-UA-Platform')
  await updateLastLogin(db, dbUser.id, clientAddress, userAgent)
  try {
    await recordSessionLogin(db, {
      sid,
      userId: dbUser.id,
      userAgent,
      platformHint,
      ip: clientAddress,
    })
  } catch (err) {
    // The signed cookie session and audit record are already written; a missing session-meta row must not fail login.
    getLogger('auth').warn('session login record failed', { userId: String(dbUser.id), err })
  }

  recordAuditEvent({
    action: 'login',
    resourceType: 'session',
    resourceId: sid,
    actorId: dbUser.id,
    actorRole: dbUser.role,
    ipAddress: clientAddress,
    userAgent,
    details: {
      method: options.authMethod ?? (options.revokeOtherSessions ? 'credential_rotation' : 'password'),
    },
  })

  return { sid, setCookie }
}

function isSessionUserWithRole(user: { role?: Role } | undefined): user is SessionUser {
  return user?.role !== undefined
}

export function userSession(session: BlogSession): SessionUser | undefined {
  const user = session.get('user')
  return isSessionUserWithRole(user) ? user : undefined
}

export async function logout(session: BlogSession): Promise<void> {
  session.unset('user')
}

export async function resolveSessionContext(
  db: Database,
  request: Request,
): Promise<SessionContext & { dirty: boolean }> {
  const session = await getRequestSession(request)
  let user = session.get('user')
  let dirty = false

  if (user && typeof user.role !== 'string') {
    let dbUser: Awaited<ReturnType<typeof findUserById>> = null
    try {
      dbUser = await findUserById(db, idFromString(user.id))
    } catch (err) {
      getLogger('auth').warn('transient db error during session back-compat lookup', {
        err: err instanceof Error ? err.message : String(err),
        userId: user.id,
      })
    }
    if (dbUser?.role && !dbUser.deletedAt) {
      const upgraded: SessionUser = {
        id: `${dbUser.id}`,
        name: dbUser.name,
        email: dbUser.email,
        website: dbUser.link,
        role: dbUser.role,
      }
      session.set('user', upgraded)
      user = upgraded
    } else {
      session.unset('user')
      user = undefined
    }
    dirty = true
  }

  if (user && user.role === undefined) {
    session.unset('user')
    user = undefined
    dirty = true
  }

  if (user) {
    const absoluteExpiry = session.get('absoluteExpiry')
    if (absoluteExpiry !== undefined && Date.now() > absoluteExpiry) {
      session.unset('user')
      user = undefined
      dirty = true
    }
  }

  if (!isSessionUserWithRole(user)) {
    return { session, user: undefined, dirty }
  }

  if (user) {
    try {
      recordSessionActivity(db, session.id)
    } catch (err) {
      // Session activity is a sliding-expiry hint; a transient write failure must not reject a live session.
      getLogger('auth').warn('session activity update failed', { sid: session.id, err })
    }
  }

  return { session, user, dirty }
}

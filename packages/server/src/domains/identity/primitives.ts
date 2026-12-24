import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { SafeUser } from '@kobato/db/sqlite/operations/identity/user'
import type { BlogSession, SessionUser } from '@kobato/server/domains/identity/types'

import { deleteSessionById, deleteSessionsOfUser } from '@kobato/db/sqlite/operations/identity/session'
import { updateLastLogin } from '@kobato/db/sqlite/operations/identity/user'
import { recordAuditEvent } from '@kobato/server/domains/audit/service'
import {
  commitSessionWithMaxAge,
  getRequestSession,
  resolveSessionMaxAge,
} from '@kobato/server/domains/identity/session-storage'
import { recordSessionActivity, recordSessionLogin } from '@kobato/server/domains/identity/sessions'
import { DomainError } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'

export interface SessionContext {
  session: BlogSession
  user: SessionUser | undefined
  dirty: boolean
}

export interface EstablishLoginOptions {
  revokeOtherSessions?: boolean
  authMethod?: string
  settings?: BlogSettingsBundle | null
}

export interface EstablishedLoginSession {
  sid: string
  setCookie: string
}

export function sessionUserFromRow(
  user: Pick<SafeUser, 'id' | 'name' | 'email' | 'link' | 'role'>,
): SessionUser | null {
  if (!user.role) {
    return null
  }
  return {
    id: `${user.id}`,
    name: user.name,
    email: user.email,
    website: user.link,
    role: user.role,
  }
}

export async function establishLoginSession(
  db: Database,
  session: BlogSession,
  dbUser: SafeUser,
  request: Request,
  clientAddress: string,
  options: EstablishLoginOptions = {},
): Promise<EstablishedLoginSession> {
  const userData = sessionUserFromRow(dbUser)
  if (!userData) {
    getLogger('auth').error('establishLoginSession called for user without role', {
      userId: String(dbUser.id),
      email: dbUser.email,
    })
    throw new DomainError('INTERNAL_SERVER_ERROR')
  }
  if (options.revokeOtherSessions) {
    await deleteSessionsOfUser(db, dbUser.id)
  }
  const previousSid = session.id
  session.rotateIdentity(userData, Date.now() + resolveSessionMaxAge(options.settings) * 1000)
  if (previousSid) {
    await deleteSessionById(db, previousSid)
  }
  const sid = session.id
  const setCookie = await commitSessionWithMaxAge(db, session, options.settings)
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

export async function logout(session: BlogSession): Promise<void> {
  session.unset('user')
}

export async function resolveSessionContext(
  db: Database,
  request: Request,
  settings?: BlogSettingsBundle | null,
): Promise<SessionContext> {
  const session = await getRequestSession(db, request)
  const user = session.get('user')
  if (!user) {
    return { session, user: undefined, dirty: false }
  }
  const absoluteExpiry = session.get('absoluteExpiry')
  if (absoluteExpiry !== undefined && Date.now() > absoluteExpiry) {
    session.unset('user')
    return { session, user: undefined, dirty: true }
  }
  recordSessionActivitySafe(db, session.id, resolveSessionMaxAge(settings))
  return { session, user, dirty: false }
}

function recordSessionActivitySafe(db: Database, sid: string, sessionMaxAge: number): void {
  if (!sid) {
    return
  }
  try {
    recordSessionActivity(db, sid, sessionMaxAge)
  } catch (err) {
    getLogger('auth').warn('session activity update failed', { sid, err })
  }
}

import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession, BlogSessionData, SessionUser } from '@kobato/server/domains/identity/types'

import { idFromString } from '@kobato/api/floor/utils/id'
import { deleteSessionById, readLiveSessionData, upsertSession } from '@kobato/db/sqlite/operations/identity/session'
import { sessionDataSchema } from '@kobato/server/domains/identity/types'
import { serverConfig } from '@kobato/server/infra/config'
import { createSignedCookie } from '@kobato/server/infra/http/signed-cookie'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('auth.session-storage')

export function createSession(sid = '', initialData: BlogSessionData = {}): BlogSession {
  let current: BlogSessionData = { ...initialData }
  let currentId = sid
  let dirty = false
  let cleared = false
  let rotated = false
  const resetData = (next: BlogSessionData): void => {
    const csrfToken = current.csrfToken
    current = csrfToken === undefined ? next : { ...next, csrfToken }
    dirty = true
  }
  return {
    get id() {
      return currentId
    },
    get data() {
      return { ...current }
    },
    get<Key extends keyof BlogSessionData>(name: Key): BlogSessionData[Key] | undefined {
      return current[name]
    },
    set<Key extends keyof BlogSessionData>(name: Key, value: BlogSessionData[Key]): void {
      current[name] = value
      dirty = true
      cleared = false
    },
    unset(name: keyof BlogSessionData): void {
      delete current[name]
      dirty = true
      cleared = false
    },
    cacheCsrfToken(token: string) {
      current.csrfToken = token
    },
    touch() {
      dirty = true
    },
    isDirty() {
      return dirty
    },
    markClean() {
      dirty = false
    },
    rotateIdentity(user: SessionUser, absoluteExpiry: number): void {
      resetData({ user, absoluteExpiry })
      currentId = crypto.randomUUID()
      rotated = true
    },
    clear() {
      resetData({})
      cleared = true
    },
    isCleared() {
      return cleared
    },
    consumeIdentityRotation() {
      const value = rotated
      rotated = false
      return value
    },
  }
}

export const SESSION_MAX_AGE = 60 * 60 * 24 * 14

export const SESSION_COOKIE_NAME = '__session'

export function resolveSessionMaxAge(settings: BlogSettingsBundle | null | undefined): number {
  const configured = settings?.limits?.sessionMaxAge
  return typeof configured === 'number' && configured > 0 ? configured : SESSION_MAX_AGE
}

const sessionCookie = createSignedCookie({
  name: SESSION_COOKIE_NAME,
  httpOnly: true,
  maxAge: SESSION_MAX_AGE,
  path: '/',
  sameSite: 'lax',
  secure: import.meta.env.PROD,
  secrets: serverConfig.security.sessionSecret,
})

async function writeSession(db: Database, id: string, data: BlogSessionData, expiresAt: Date): Promise<void> {
  const userId = data.user ? idFromString(data.user.id) : null
  await upsertSession(db, { id, userId, data, expiresAt })
}

export async function getSession(db: Database, cookieHeader: string | null): Promise<BlogSession> {
  const sid = await sessionCookie.parse(cookieHeader)
  if (sid === null) {
    return createSession()
  }
  const raw = await readLiveSessionData(db, sid)
  if (raw === null) {
    return createSession()
  }
  const parsed = sessionDataSchema.safeParse(raw)
  if (!parsed.success) {
    log.warn('session parse failed', { id: sid })
    return createSession()
  }
  return createSession(sid, parsed.data)
}

export function destroySession(session: BlogSession): void {
  session.clear()
}

export async function commitSession(
  db: Database,
  session: BlogSession,
  options?: { maxAge?: number },
): Promise<string> {
  const maxAge = options?.maxAge ?? SESSION_MAX_AGE
  const id = session.id || crypto.randomUUID()
  const expires = new Date(Date.now() + maxAge * 1000)
  await writeSession(db, id, session.data, expires)
  session.markClean()
  return sessionCookie.serializeValue(id, maxAge)
}

export async function commitSessionWithMaxAge(
  db: Database,
  session: BlogSession,
  settings?: BlogSettingsBundle | null,
): Promise<string> {
  const maxAge = resolveSessionMaxAge(settings)
  await writeSession(db, session.id, session.data, new Date(Date.now() + maxAge * 1000))
  session.markClean()
  return sessionCookie.serializeValue(session.id, maxAge)
}

export async function resolveSessionCookie(
  db: Database,
  session: BlogSession,
  settings?: BlogSettingsBundle | null,
): Promise<string | null> {
  const rotated = session.consumeIdentityRotation()
  if (session.isCleared()) {
    if (session.id) {
      await deleteSessionById(db, session.id)
    }
    const cookie = sessionCookie.serializeExpired()
    session.markClean()
    return cookie
  }
  if (session.isDirty() || rotated) {
    return commitSessionWithMaxAge(db, session, settings)
  }
  return null
}

export async function getRequestSession(db: Database, request: Request): Promise<BlogSession> {
  return getSession(db, request.headers.get('Cookie'))
}

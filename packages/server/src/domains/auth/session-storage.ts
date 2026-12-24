import type { Role } from '@kobato/api/floor/auth/roles'
import type { Database } from '@kobato/db/sqlite/database'

import { isRole } from '@kobato/api/floor/auth/roles'
import { idFromString } from '@kobato/api/floor/utils/id'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { deleteSessionById, readLiveSessionData, upsertSession } from '@kobato/db/sqlite/operations/identity/session'
import { getBlogSettingsBundleSync } from '@kobato/server/floor/settings/snapshot'
import { serverConfig } from '@kobato/server/infra/config'
import { createSignedCookie } from '@kobato/server/infra/http/signed-cookie'
import { getLogger } from '@kobato/server/infra/logger'
import { CallbackSlot, defineSharedInstance, sharedInstance } from '@kobato/server/infra/shared-instance'

const log = getLogger('auth.session-storage')

const sessionDbKey = defineSharedInstance<CallbackSlot<() => Database>>('domains/auth.session-storage.db')
const resolveDbSlot = sharedInstance(sessionDbKey, () => new CallbackSlot<() => Database>())

export function wireSessionStorageDb(deps: { getDb: () => Database }): void {
  resolveDbSlot.set(deps.getDb)
}

function requireDb(): Database {
  return resolveDbSlot.require('session storage used before wireSessionStorageDb')()
}

export interface SessionUser {
  id: string
  name: string
  email: string
  website: string | null
  role: Role
}

export interface PendingOtpUser {
  userId: string
  email: string
  expiresAt: number
  sentAt: number
}

export interface BlogSessionData {
  user?: SessionUser
  pendingOtpUser?: PendingOtpUser
  otpFailCount?: number
  csrfToken?: string
  absoluteExpiry?: number
  setupTokenVerified?: boolean
  setupTokenVerifiedFor?: string
}

export interface BlogSession {
  readonly id: string
  readonly data: BlogSessionData
  get<Key extends keyof BlogSessionData>(name: Key): BlogSessionData[Key] | undefined
  set<Key extends keyof BlogSessionData>(name: Key, value: BlogSessionData[Key]): void
  unset(name: keyof BlogSessionData): void
  cacheCsrfToken(token: string): void
  touch(): void
  isDirty(): boolean
  markClean(): void
  rotateIdentity(user: SessionUser, absoluteExpiry: number): void
  clear(): void
}

function isSessionUser(value: unknown): value is SessionUser {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.email === 'string' &&
    (typeof value.website === 'string' || value.website === null) &&
    isRole(value.role)
  )
}

function isPendingOtpUser(value: unknown): value is PendingOtpUser {
  return (
    isRecord(value) &&
    typeof value.userId === 'string' &&
    typeof value.email === 'string' &&
    typeof value.expiresAt === 'number' &&
    typeof value.sentAt === 'number'
  )
}

function assignField<K extends keyof BlogSessionData>(
  target: BlogSessionData,
  key: K,
  value: unknown,
  guard: (value: unknown) => value is BlogSessionData[K],
): void {
  if (guard(value)) {
    target[key] = value
  }
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number'
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean'
}

function sessionDataFromRecord(raw: Record<string, unknown>): BlogSessionData {
  const data: BlogSessionData = {}
  assignField(data, 'user', raw.user, isSessionUser)
  assignField(data, 'pendingOtpUser', raw.pendingOtpUser, isPendingOtpUser)
  assignField(data, 'otpFailCount', raw.otpFailCount, isNumber)
  assignField(data, 'csrfToken', raw.csrfToken, isString)
  assignField(data, 'absoluteExpiry', raw.absoluteExpiry, isNumber)
  assignField(data, 'setupTokenVerified', raw.setupTokenVerified, isBoolean)
  assignField(data, 'setupTokenVerifiedFor', raw.setupTokenVerifiedFor, isString)
  return data
}

function createBlogSession(initialData: BlogSessionData = {}, initialId = ''): BlogSession {
  let current: BlogSessionData = { ...initialData }
  let currentId = initialId
  let dirty = false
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
    },
    unset(name: keyof BlogSessionData): void {
      delete current[name]
      dirty = true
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
      const csrfToken = current.csrfToken
      current = { user, absoluteExpiry }
      if (csrfToken !== undefined) {
        current.csrfToken = csrfToken
      }
      currentId = crypto.randomUUID()
      dirty = true
    },
    clear() {
      const csrfToken = current.csrfToken
      current = {}
      if (csrfToken !== undefined) {
        current.csrfToken = csrfToken
      }
      dirty = true
    },
  }
}

export const SESSION_MAX_AGE = 60 * 60 * 24 * 14

export const SESSION_COOKIE_NAME = '__session'

export function resolveSessionMaxAge(): number {
  const bundle = getBlogSettingsBundleSync()
  const configured = bundle?.limits?.sessionMaxAge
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

async function writeSession(id: string, data: BlogSessionData, expires: Date | undefined): Promise<void> {
  const payload = data
  const expiresAt = expires ?? new Date(Date.now() + resolveSessionMaxAge() * 1000)
  const userId = data.user ? idFromString(data.user.id) : null
  await upsertSession(requireDb(), { id, userId, data: payload, expiresAt })
}

export async function getSession(cookieHeader: string | null): Promise<BlogSession> {
  const sid = await sessionCookie.parse(cookieHeader)
  if (sid === null) {
    return createBlogSession()
  }
  const data = await readLiveSessionData(requireDb(), sid)
  if (data === null) {
    return createBlogSession()
  }
  if (!isRecord(data)) {
    log.warn('session parse failed', { id: sid })
    return createBlogSession()
  }
  return createBlogSession(sessionDataFromRecord(data), sid)
}

export async function commitSession(session: BlogSession, options?: { maxAge?: number }): Promise<string> {
  const maxAge = options?.maxAge ?? SESSION_MAX_AGE
  const expires = new Date(Date.now() + maxAge * 1000)
  const id = session.id || crypto.randomUUID()
  await writeSession(id, session.data, expires)
  session.markClean()
  return sessionCookie.serializeValue(id, maxAge)
}

export async function destroySession(session: BlogSession): Promise<string> {
  if (session.id) {
    await deleteSessionById(requireDb(), session.id)
  }
  session.clear()
  session.markClean()
  return sessionCookie.serializeExpired()
}

export async function commitSessionWithMaxAge(session: BlogSession): Promise<string> {
  return commitSession(session, { maxAge: resolveSessionMaxAge() })
}

export async function getRequestSession(request: Request): Promise<BlogSession> {
  return getSession(request.headers.get('Cookie'))
}

export function buildSessionWithSid(sid: string, data: BlogSessionData): BlogSession {
  return createBlogSession(data, sid)
}

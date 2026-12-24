import type { Database } from '@kobato/db/sqlite/database'

import { idFromString } from '@kobato/api/floor/utils/id'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { deleteSessionById, readLiveSessionData, upsertSession } from '@kobato/db/sqlite/operations/identity/session'
import { getBlogSettingsBundleSync } from '@kobato/server/floor/settings/snapshot'
import { serverConfig } from '@kobato/server/infra/config'
import { createSignedCookie } from '@kobato/server/infra/http/signed-cookie'
import { getLogger } from '@kobato/server/infra/logger'
import { CallbackSlot, defineSharedInstance, sharedInstance } from '@kobato/server/infra/shared-instance'
import z from 'zod'

const log = getLogger('auth.session-storage')

const sessionDbKey = defineSharedInstance<CallbackSlot<() => Database>>('domains/auth.session-storage.db')
const resolveDbSlot = sharedInstance(sessionDbKey, () => new CallbackSlot<() => Database>())

export function wireSessionStorageDb(deps: { getDb: () => Database }): void {
  resolveDbSlot.set(deps.getDb)
}

function requireDb(): Database {
  return resolveDbSlot.require('session storage used before wireSessionStorageDb')()
}

const sessionUserSchema = z.object({
  id: verbatimStringSchema,
  name: verbatimStringSchema,
  email: verbatimStringSchema,
  website: z.nullable(verbatimStringSchema),
  role: z.enum(['visitor', 'author', 'admin']),
})

const pendingOtpUserSchema = z.object({
  userId: verbatimStringSchema,
  email: verbatimStringSchema,
  expiresAt: z.number(),
  sentAt: z.number(),
})

const sessionDataSchema = z.object({
  user: z.optional(sessionUserSchema).catch(() => undefined),
  pendingOtpUser: z.optional(pendingOtpUserSchema).catch(() => undefined),
  otpFailCount: z.optional(z.number()).catch(() => undefined),
  csrfToken: z.optional(verbatimStringSchema).catch(() => undefined),
  absoluteExpiry: z.optional(z.number()).catch(() => undefined),
  setupTokenVerified: z.optional(z.boolean()).catch(() => undefined),
  setupTokenVerifiedFor: z.optional(verbatimStringSchema).catch(() => undefined),
})

export type SessionUser = z.output<typeof sessionUserSchema>
export type PendingOtpUser = z.output<typeof pendingOtpUserSchema>
export type BlogSessionData = z.output<typeof sessionDataSchema>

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

export function createSession(sid = '', initialData: BlogSessionData = {}): BlogSession {
  let current: BlogSessionData = { ...initialData }
  let currentId = sid
  let dirty = false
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
      resetData({ user, absoluteExpiry })
      currentId = crypto.randomUUID()
    },
    clear() {
      resetData({})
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
  const expiresAt = expires ?? new Date(Date.now() + resolveSessionMaxAge() * 1000)
  const userId = data.user ? idFromString(data.user.id) : null
  await upsertSession(requireDb(), { id, userId, data, expiresAt })
}

export async function getSession(cookieHeader: string | null): Promise<BlogSession> {
  const sid = await sessionCookie.parse(cookieHeader)
  if (sid === null) {
    return createSession()
  }
  const raw = await readLiveSessionData(requireDb(), sid)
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

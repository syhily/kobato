import type { Role } from '@kobato/api/floor/auth/roles'

import { hasAtLeast } from '@kobato/api/floor/auth/roles'
import { idFromString } from '@kobato/api/floor/utils/id'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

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

export const sessionDataSchema = z.object({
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
  isCleared(): boolean
  consumeIdentityRotation(): boolean
}

export interface Actor {
  readonly id: number
  readonly role: Role
}

export function actorOf(user: { id: string | number; role: Role }): Actor {
  return { id: idFromString(user.id), role: user.role }
}

export function isAdmin(actor: { role: Role }): boolean {
  return actor.role === 'admin'
}

export function isOwner(actor: Actor, ownerId: number | null): boolean {
  return ownerId !== null && ownerId === actor.id
}

export function isCommentOwner(actor: Actor, row: { userId: number | null }): boolean {
  return isOwner(actor, row.userId)
}

export function canEditPost(actor: Actor, post: { authorId: number | null }): boolean {
  return isAdmin(actor) || isOwner(actor, post.authorId)
}

export function canEditImage(actor: Actor, img: { uploaderId: number | null }): boolean {
  return isAdmin(actor) || isOwner(actor, img.uploaderId)
}

export function canSetBadge(actor: Actor): boolean {
  return hasAtLeast(actor.role, 'author')
}

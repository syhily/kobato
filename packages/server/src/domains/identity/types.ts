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
}

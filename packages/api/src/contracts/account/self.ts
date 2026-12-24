import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import {
  MAX_PASSWORD_BYTES,
  MIN_PASSWORD_LENGTH,
  passwordWithinBcryptLimit,
  PASSWORD_COMPLEXITY_RE,
} from '@kobato/api/floor/auth/security'
import { optionalHttpUrlSchema } from '@kobato/api/floor/utils/url-schema'
import z from 'zod'

export const LOGIN_METHODS = ['password', 'magic-link', 'passkey'] as const
export const loginMethodSchema = z.enum(LOGIN_METHODS)
export type LoginMethod = z.output<typeof loginMethodSchema>

export const passwordValidationMessages = {
  passwordTooShort: 'auth.validation.passwordTooShort',
  passwordTooLong: 'auth.validation.passwordTooLong',
  passwordComplexity: 'auth.validation.passwordComplexity',
} as const satisfies Record<string, UiMessageId>

// oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a password keeps the exact bytes its owner typed
export const newPasswordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, passwordValidationMessages.passwordTooShort)
  .superRefine((value, ctx) => {
    if (!passwordWithinBcryptLimit(value)) {
      ctx.addIssue({
        code: 'custom',
        message: passwordValidationMessages.passwordTooLong,
        params: { max: MAX_PASSWORD_BYTES },
      })
    }
    if (!PASSWORD_COMPLEXITY_RE.test(value)) {
      ctx.addIssue({ code: 'custom', message: passwordValidationMessages.passwordComplexity })
    }
  })

export const accountProfileDto = z.object({
  id: z.string().trim(),
  name: z.string().trim(),
  email: z.string().trim(),
  link: z.string().trim(),
  role: z.enum(['admin', 'author', 'visitor']).nullable(),
  badgeName: z.string().trim(),
  badgeColor: z.string().trim(),
  createdAt: z.string().trim().nullable(),
  lastIp: z.string().trim().nullable(),
  lastUa: z.string().trim().nullable(),
  loginMethod: loginMethodSchema,
})
export type AccountProfile = z.output<typeof accountProfileDto>

export const accountProfileOutputSchema = z.object({
  user: accountProfileDto,
  passkeyEnabled: z.boolean(),
  mailReady: z.boolean(),
})
export type AccountProfileOutput = z.output<typeof accountProfileOutputSchema>

export const accountUpdateProfileInput = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  link: z.union([optionalHttpUrlSchema, z.null()]).optional(),
  badgeName: z.union([z.string().trim().max(20), z.null()]).optional(),
  badgeColor: z.union([z.string().trim().max(7), z.null()]).optional(),
  badgeTextColor: z.union([z.string().trim().max(7), z.null()]).optional(),
  receiveEmail: z.boolean().optional(),
})
export type AccountUpdateProfileInput = z.output<typeof accountUpdateProfileInput>

export const accountSessionDto = z.object({
  sid: z.string().trim(),
  userId: z.int(),
  label: z.string().trim(),
  ip: z.string().trim(),
  loginAt: z.date(),
  lastActiveAt: z.date(),
  expiresAt: z.date(),
  isCurrent: z.boolean(),
})
export type AccountSessionDto = z.output<typeof accountSessionDto>

export const accountSessionsOutputSchema = z.array(accountSessionDto)
export type AccountSessionsOutput = z.output<typeof accountSessionsOutputSchema>

export const accountUserDto = z.object({
  id: z.string().trim(),
  name: z.string().trim(),
  email: z.string().trim(),
  link: z.string().trim().nullable(),
  badgeName: z.string().trim().nullable(),
  badgeColor: z.string().trim().nullable(),
  badgeTextColor: z.string().trim().nullable(),
  role: z.enum(['admin', 'author', 'visitor']).nullable(),
  emailVerified: z.boolean(),
})
export type AccountUserDto = z.output<typeof accountUserDto>

export const accountUpdateProfileOutputSchema = z.object({ user: accountUserDto })
export type AccountUpdateProfileOutput = z.output<typeof accountUpdateProfileOutputSchema>

export const accountUpdatePasswordInput = z.object({
  // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a password keeps the exact bytes its owner typed
  oldPassword: z.string().min(1),
  newPassword: newPasswordSchema,
})
export type AccountUpdatePasswordInput = z.output<typeof accountUpdatePasswordInput>

export const accountRevokeSessionInput = z.object({ id: z.string().trim().min(1) })

export const accountRevokeSessionOutputSchema = z.object({
  success: z.boolean(),
  currentSession: z.boolean(),
})
export type AccountRevokeSessionOutput = z.output<typeof accountRevokeSessionOutputSchema>

export const accountSetLoginMethodInput = z.object({ method: loginMethodSchema })
export type AccountSetLoginMethodInput = z.output<typeof accountSetLoginMethodInput>

export interface MySessionItem {
  sid: string
  label: string
  ip: string
  loginAtIso: string
  lastActiveAtIso: string
  expiresAtIso: string
  isCurrent: boolean
}

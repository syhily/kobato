import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { newPasswordSchema } from '@kobato/api/contracts/account/self'
import { MAX_PASSWORD_LENGTH } from '@kobato/api/floor/auth/security'
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from '@kobato/api/floor/i18n/locales'
import { optionalHttpUrlOrEmptyStringSchema } from '@kobato/api/floor/utils/url-schema'
import z from 'zod'

export const authValidationMessages = {
  siteNameRequired: 'auth.validation.siteNameRequired',
  nameRequired: 'auth.validation.nameRequired',
  emailInvalid: 'auth.validation.emailInvalid',
  updateFieldRequired: 'auth.validation.updateFieldRequired',
} as const satisfies Record<string, UiMessageId>

export const signInSchema = z.object({
  email: z.email(),
  // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a password keeps the exact bytes its owner typed
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
})
export type SignInInput = z.output<typeof signInSchema>

export const signUpAdminSchema = z.object({
  title: z
    .string({ message: authValidationMessages.siteNameRequired })
    .trim()
    .min(1, authValidationMessages.siteNameRequired),
  name: z.string({ message: authValidationMessages.nameRequired }).trim().min(1, authValidationMessages.nameRequired),
  email: z.email({ message: authValidationMessages.emailInvalid }),
  password: newPasswordSchema,
  locale: z.enum(SUPPORTED_LOCALES).default(DEFAULT_LOCALE),
})
export type SignUpAdminInput = z.output<typeof signUpAdminSchema>

export const updateUserSchema = z
  .object({
    userId: z.string().trim(),
    name: z.string().trim().min(1).optional(),
    email: z.email().optional(),
    link: optionalHttpUrlOrEmptyStringSchema,
    badgeName: z.string().trim().optional(),
    badgeColor: z.string().trim().optional(),
    badgeTextColor: z
      .union([z.string().trim(), z.null()])
      .optional()
      .transform((value) => (value === undefined ? undefined : value && value.trim() !== '' ? value : null)),
  })
  .refine(({ userId: _userId, ...patch }) => Object.values(patch).some((value) => value !== undefined), {
    error: authValidationMessages.updateFieldRequired,
  })
export type UpdateUserInput = z.output<typeof updateUserSchema>

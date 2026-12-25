import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { errorMessageDescriptorSchema, optionalErrorMessageDescriptorSchema } from '@kobato/api/contracts/primitives'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const AUTH_ACTION_REDIRECT_FALLBACK = '/admin'
export const INVALID_CREDENTIALS_URL_ERROR = 'invalid_credentials'

export function authErrorMessageIdFromUrl(code: string): UiMessageId | null {
  return code === INVALID_CREDENTIALS_URL_ERROR ? 'auth.signin.error.invalidCredentials' : null
}
export const AUTH_STATUS_REDIRECT_FALLBACK = '/'

const redirectTarget = z.string().trim().nullish()

export const AUTH_SIGNIN_VIEW_ACTIONS = ['magiclink', 'lostpassword', 'resetpassword', 'accept-invite'] as const
export type AuthSigninViewAction = (typeof AUTH_SIGNIN_VIEW_ACTIONS)[number]
const AUTH_SIGNIN_ACTIONS = ['login', 'verifyotp', ...AUTH_SIGNIN_VIEW_ACTIONS] as const
const authSigninActionSchema = z.enum(AUTH_SIGNIN_ACTIONS)

export const authStatusInput = z.object({
  redirectTo: redirectTarget,
  action: z.string().trim().nullish(),
  token: z.string().trim().nullish(),
  error: z.string().trim().nullish(),
})

const authFlowRedirectDto = z.object({ type: z.literal('redirect'), to: z.string().trim() })
const authFlowErrorDto = z.object({
  type: z.literal('error'),
  message: verbatimStringSchema,
  descriptor: optionalErrorMessageDescriptorSchema,
})
const authFlowSuccessDto = z.object({
  type: z.literal('success'),
  message: verbatimStringSchema,
  descriptor: optionalErrorMessageDescriptorSchema,
})
export const authFlowOutputSchema = z.discriminatedUnion('type', [
  authFlowRedirectDto,
  authFlowErrorDto,
  authFlowSuccessDto,
])
export type AuthFlowOutput = z.output<typeof authFlowOutputSchema>

const authStatusRedirectDto = z.object({ kind: z.literal('redirect'), to: z.string().trim() })
const authStatusViewDto = z.object({
  kind: z.literal('view'),
  redirectTo: z.string().trim(),
  action: authSigninActionSchema,
  tokenError: z.string().trim().nullable(),
  resetToken: z.string().trim().nullable(),
  magicToken: z.string().trim().nullable(),
  authError: z.string().trim().nullable(),
  csrfToken: z.string().trim().nullable(),
  pendingOtpEmail: z.string().trim().optional(),
  pendingOtpSentAt: z.number().optional(),
})
export const authStatusOutputSchema = z.discriminatedUnion('kind', [authStatusRedirectDto, authStatusViewDto])
export type AuthStatusOutput = z.output<typeof authStatusOutputSchema>

export const authIdentifyInput = z.object({ email: z.string().trim(), redirectTo: redirectTarget })

export const authIdentifyOutputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('passkey') }),
  z.object({ kind: z.literal('password') }),
  z.object({
    kind: z.literal('magic-link-sent'),
    message: z.string().trim(),
    descriptor: errorMessageDescriptorSchema,
  }),
  z.object({
    kind: z.literal('error'),
    message: verbatimStringSchema,
    descriptor: optionalErrorMessageDescriptorSchema,
  }),
])
export type AuthIdentifyOutput = z.output<typeof authIdentifyOutputSchema>

export const authLoginInput = z.object({
  email: z.string().trim(),
  // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a password keeps the exact bytes its owner typed
  password: z.string(),
  redirectTo: redirectTarget,
})

export const authLogoutInput = z.object({ redirectTo: redirectTarget })

export const authMagicLinkInput = z.object({ token: z.string().trim(), redirectTo: redirectTarget })

export const authOtpVerifyInput = z.object({ code: z.string().trim(), redirectTo: redirectTarget })

export const authOtpResendInput = z.object({})

export const authOtpCancelInput = z.object({ redirectTo: redirectTarget })

export const authPasswordResetRequestInput = z.object({ email: z.string().trim() })

export const authPasswordResetInput = z.object({
  token: z.string().trim(),
  // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a password keeps the exact bytes its owner typed
  password: z.string(),
  purpose: z.enum(['password-reset', 'author-invite']).default('password-reset'),
  redirectTo: redirectTarget,
})

export const passkeyAuthFinishInput = z.object({
  response: z.string().trim(),
  challenge: z.string().trim(),
  redirectTo: redirectTarget,
})

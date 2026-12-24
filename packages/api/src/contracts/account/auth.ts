import { errorMessageDescriptorSchema, optionalErrorMessageDescriptorSchema } from '@kobato/api/contracts/primitives'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const AUTH_ACTION_REDIRECT_FALLBACK = '/admin'
export const AUTH_STATUS_REDIRECT_FALLBACK = '/'

const redirectTarget = z.string().trim().nullish()

export const AUTH_SIGNIN_VIEW_ACTIONS = ['magiclink', 'lostpassword', 'resetpassword', 'accept-invite'] as const
export type AuthSigninViewAction = (typeof AUTH_SIGNIN_VIEW_ACTIONS)[number]
export const AUTH_SIGNIN_ACTIONS = ['login', 'verifyotp', ...AUTH_SIGNIN_VIEW_ACTIONS] as const
export const authSigninActionSchema = z.enum(AUTH_SIGNIN_ACTIONS)
export type AuthSigninAction = z.output<typeof authSigninActionSchema>

export const authStatusInput = z.object({
  redirectTo: redirectTarget,
  action: z.string().trim().nullish(),
  token: z.string().trim().nullish(),
  error: z.string().trim().nullish(),
})
export type AuthStatusInput = z.input<typeof authStatusInput>

export const authFlowRedirectDto = z.object({ type: z.literal('redirect'), to: z.string().trim() })
export const authFlowErrorDto = z.object({
  type: z.literal('error'),
  message: verbatimStringSchema,
  descriptor: optionalErrorMessageDescriptorSchema,
})
export const authFlowSuccessDto = z.object({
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

export const authStatusRedirectDto = z.object({ kind: z.literal('redirect'), to: z.string().trim() })
export const authStatusViewDto = z.object({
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
export type AuthStatusView = Extract<AuthStatusOutput, { kind: 'view' }>

export const authIdentifyInput = z.object({ email: z.string().trim(), redirectTo: redirectTarget })
export type AuthIdentifyInput = z.input<typeof authIdentifyInput>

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
export type AuthLoginInput = z.input<typeof authLoginInput>

export const authLogoutInput = z.object({ redirectTo: redirectTarget })
export type AuthLogoutInput = z.input<typeof authLogoutInput>

export const authMagicLinkInput = z.object({ token: z.string().trim(), redirectTo: redirectTarget })
export type AuthMagicLinkInput = z.input<typeof authMagicLinkInput>

export const authOtpVerifyInput = z.object({ code: z.string().trim(), redirectTo: redirectTarget })
export type AuthOtpVerifyInput = z.input<typeof authOtpVerifyInput>

export const authOtpResendInput = z.object({})
export type AuthOtpResendInput = z.input<typeof authOtpResendInput>

export const authOtpCancelInput = z.object({ redirectTo: redirectTarget })
export type AuthOtpCancelInput = z.input<typeof authOtpCancelInput>

export const authPasswordResetRequestInput = z.object({ email: z.string().trim() })
export type AuthPasswordResetRequestInput = z.input<typeof authPasswordResetRequestInput>

export const authPasswordResetInput = z.object({
  token: z.string().trim(),
  // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a password keeps the exact bytes its owner typed
  password: z.string(),
  purpose: z.enum(['password-reset', 'author-invite']).default('password-reset'),
  redirectTo: redirectTarget,
})
export type AuthPasswordResetInput = z.input<typeof authPasswordResetInput>

export const passkeyAuthFinishInput = z.object({
  response: z.string().trim(),
  challenge: z.string().trim(),
  redirectTo: redirectTarget,
})
export type PasskeyAuthFinishInput = z.input<typeof passkeyAuthFinishInput>

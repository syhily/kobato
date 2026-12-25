import type { AuthSigninViewAction, AuthStatusOutput } from '@kobato/api/contracts/account/auth'
import type { VerificationPurpose } from '@kobato/db/sqlite/operations/identity/verification'

import { AUTH_SIGNIN_VIEW_ACTIONS, AUTH_STATUS_REDIRECT_FALLBACK } from '@kobato/api/contracts/account/auth'
import { safeRedirectPath } from '@kobato/api/floor/utils/safe-url'
import { accountAuthContract } from '@kobato/api/rpc/account/auth'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { hasApprovedComments } from '@kobato/server/domains/engagement/comments/public-query'
import { handleCredentialLogin } from '@kobato/server/domains/identity/credential'
import { handleIdentify } from '@kobato/server/domains/identity/identify'
import { handleMagicLinkConsume } from '@kobato/server/domains/identity/magic-link'
import {
  handleOtpCancel,
  handleOtpResend,
  handleOtpVerify,
  readLivePendingOtp,
} from '@kobato/server/domains/identity/otp'
import { requestPasswordReset, resetPasswordWithToken } from '@kobato/server/domains/identity/password-reset'
import { logout } from '@kobato/server/domains/identity/primitives'
import { peekToken } from '@kobato/server/domains/identity/verification-tokens'
import { safeActionRedirect } from '@kobato/server/http/controllers/account/auth-shared'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { createServerTranslator } from '@kobato/server/infra/i18n'

const impl = implementForAccess(accountAuthContract, 'public')

const VIEW_ACTIONS: readonly string[] = AUTH_SIGNIN_VIEW_ACTIONS

function isSigninViewAction(action: string): action is AuthSigninViewAction {
  return VIEW_ACTIONS.includes(action)
}

const ACTION_TOKEN_PURPOSE: Readonly<Record<string, VerificationPurpose | undefined>> = {
  resetpassword: 'password-reset',
  'accept-invite': 'author-invite',
  magiclink: 'signin-link',
}

const status = impl.status.handler(async ({ input, context }): Promise<AuthStatusOutput> => {
  const { session, db, viewer, localization } = context
  const redirectTo = safeRedirectPath(input.redirectTo ?? null, AUTH_STATUS_REDIRECT_FALLBACK, context.request.url)
  const action = input.action ?? null

  if (viewer) {
    return { kind: 'redirect', to: redirectTo }
  }

  const invalidTokenText = createServerTranslator(localization.locale).format('auth.signin.error.invalidToken')
  let tokenError: string | null = null
  let resetToken: string | null = null
  let magicToken: string | null = null

  const tokenPurpose = action === null ? undefined : ACTION_TOKEN_PURPOSE[action]
  if (tokenPurpose !== undefined) {
    const token = input.token
    const valid = token != null && token !== '' && (await peekToken(db, token, tokenPurpose)) !== null
    if (!valid) {
      tokenError = invalidTokenText
    } else if (tokenPurpose === 'signin-link') {
      magicToken = token
    } else {
      resetToken = token
    }
  }

  const otpState = readLivePendingOtp(session)
  if (otpState.expired) {
    return { kind: 'redirect', to: `/admin/signin?redirect_to=${encodeURIComponent(redirectTo)}` }
  }
  const pendingOtpUser = otpState.pending
  const csrfToken = session.get('csrfToken') ?? null
  if (pendingOtpUser) {
    return {
      kind: 'view',
      redirectTo,
      action: 'verifyotp',
      tokenError,
      resetToken,
      magicToken,
      pendingOtpEmail: pendingOtpUser.email,
      pendingOtpSentAt: pendingOtpUser.sentAt,
      authError: input.error ?? null,
      csrfToken: typeof csrfToken === 'string' ? csrfToken : null,
    }
  }

  return {
    kind: 'view',
    redirectTo,
    action: action !== null && isSigninViewAction(action) ? action : 'login',
    tokenError,
    resetToken,
    magicToken,
    authError: input.error ?? null,
    csrfToken: typeof csrfToken === 'string' ? csrfToken : null,
  }
})

const identify = impl.identify.handler(async ({ input, context }) =>
  handleIdentify(context, input.email, safeActionRedirect(input.redirectTo, context)),
)

const login = impl.login.handler(({ input, context }) =>
  handleCredentialLogin(
    context,
    { email: input.email, password: input.password },
    safeActionRedirect(input.redirectTo, context),
  ),
)

const logoutFlow = impl.logout.handler(async ({ input, context }) => {
  const { session } = context
  const user = session.get('user')
  logout(session)
  if (user) {
    recordAuditEventFromContext(context, {
      action: 'logout',
      resourceType: 'session',
      resourceId: session.id,
    })
  }
  return { type: 'redirect' as const, to: safeActionRedirect(input.redirectTo, context) }
})

const magicLink = impl.magicLink.handler(({ input, context }) =>
  handleMagicLinkConsume(context, input.token, safeActionRedirect(input.redirectTo, context)),
)

const otpVerify = impl.otpVerify.handler(({ input, context }) =>
  handleOtpVerify(context, input.code, safeActionRedirect(input.redirectTo, context)),
)

const otpResend = impl.otpResend.handler(({ context }) => handleOtpResend(context))

const otpCancel = impl.otpCancel.handler(({ input, context }) =>
  handleOtpCancel(context, safeActionRedirect(input.redirectTo, context)),
)

const passwordResetRequest = impl.passwordResetRequest.handler(({ input, context }) =>
  requestPasswordReset(context, input.email, { hasApprovedComments }),
)

const passwordReset = impl.passwordReset.handler(({ input, context }) =>
  resetPasswordWithToken(
    context,
    { token: input.token, password: input.password, purpose: input.purpose },
    safeActionRedirect(input.redirectTo, context),
  ),
)

export const authRouter = impl.router({
  status,
  identify,
  login,
  logout: logoutFlow,
  magicLink,
  otpVerify,
  otpResend,
  otpCancel,
  passwordResetRequest,
  passwordReset,
})

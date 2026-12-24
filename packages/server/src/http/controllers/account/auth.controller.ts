import type { AuthSigninViewAction, AuthStatusOutput } from '@kobato/api/contracts/account/auth'
import type { AuthFlowResult } from '@kobato/server/domains/identity/shared'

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
import { destroySession } from '@kobato/server/domains/identity/session-storage'
import { peekToken } from '@kobato/server/domains/identity/verification-tokens'
import { safeActionRedirect, authFlowOutputOf } from '@kobato/server/http/controllers/account/auth-shared'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { createServerTranslator } from '@kobato/server/infra/i18n'

const VIEW_ACTIONS: readonly string[] = AUTH_SIGNIN_VIEW_ACTIONS

function isSigninViewAction(action: string): action is AuthSigninViewAction {
  return VIEW_ACTIONS.includes(action)
}

function sessionCsrfToken(context: { session: { get(key: string): unknown } }): string | null {
  const token = context.session.get('csrfToken')
  return typeof token === 'string' ? token : null
}

const status = implementForAccess(accountAuthContract, 'public').status.handler(
  async ({ input, context }): Promise<AuthStatusOutput> => {
    const { session, db, viewer, localization } = context
    const redirectTo = safeRedirectPath(input.redirectTo ?? null, AUTH_STATUS_REDIRECT_FALLBACK, context.request.url)
    const action = input.action ?? null

    if (viewer) {
      return { kind: 'redirect', to: redirectTo }
    }

    const invalidTokenText = createServerTranslator(localization.locale).format('auth.signin.error.invalidToken')
    let tokenError: string | null = null
    let resetToken: string | null = null
    if (
      (action === 'resetpassword' || action === 'accept-invite') &&
      input.token !== null &&
      input.token !== undefined
    ) {
      if (input.token === '') {
        tokenError = invalidTokenText
      } else {
        const purpose = action === 'resetpassword' ? 'password-reset' : 'author-invite'
        const result = await peekToken(db, input.token, purpose)
        if (result === null) {
          tokenError = invalidTokenText
        } else {
          resetToken = input.token
        }
      }
    }

    let magicToken: string | null = null
    if (action === 'magiclink') {
      if (!input.token) {
        tokenError = invalidTokenText
      } else {
        const result = await peekToken(db, input.token, 'signin-link')
        if (result === null) {
          tokenError = invalidTokenText
        } else {
          magicToken = input.token
        }
      }
    }

    const otpState = readLivePendingOtp(session)
    if (otpState.expired) {
      return { kind: 'redirect', to: `/admin/signin?redirect_to=${encodeURIComponent(redirectTo)}` }
    }
    const pendingOtpUser = otpState.pending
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
        csrfToken: sessionCsrfToken(context),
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
      csrfToken: sessionCsrfToken(context),
    }
  },
)

const identify = implementForAccess(accountAuthContract, 'public').identify.handler(async ({ input, context }) =>
  handleIdentify(context, input.email, safeActionRedirect(input.redirectTo, context)),
)

const login = implementForAccess(accountAuthContract, 'public').login.handler(async ({ input, context }) => {
  const result: AuthFlowResult = await handleCredentialLogin(
    context,
    { email: input.email, password: input.password },
    safeActionRedirect(input.redirectTo, context),
  )
  return authFlowOutputOf(result, context)
})

const logoutFlow = implementForAccess(accountAuthContract, 'public').logout.handler(async ({ input, context }) => {
  const { session } = context
  const user = session.get('user')
  await logout(session)
  if (user) {
    recordAuditEventFromContext(context, {
      action: 'logout',
      resourceType: 'session',
      resourceId: session.id,
    })
  }
  context.responseHeaders.append('Set-Cookie', await destroySession(context.db, session))
  return { type: 'redirect' as const, to: safeActionRedirect(input.redirectTo, context) }
})

const magicLink = implementForAccess(accountAuthContract, 'public').magicLink.handler(async ({ input, context }) => {
  const result = await handleMagicLinkConsume(context, input.token, safeActionRedirect(input.redirectTo, context))
  return authFlowOutputOf(result, context)
})

const otpVerify = implementForAccess(accountAuthContract, 'public').otpVerify.handler(async ({ input, context }) => {
  const result = await handleOtpVerify(context, input.code, safeActionRedirect(input.redirectTo, context))
  return authFlowOutputOf(result, context)
})

const otpResend = implementForAccess(accountAuthContract, 'public').otpResend.handler(async ({ context }) => {
  const result = await handleOtpResend(context)
  return authFlowOutputOf(result, context)
})

const otpCancel = implementForAccess(accountAuthContract, 'public').otpCancel.handler(async ({ input, context }) => {
  const result = await handleOtpCancel(context, safeActionRedirect(input.redirectTo, context))
  return authFlowOutputOf(result, context)
})

const passwordResetRequest = implementForAccess(accountAuthContract, 'public').passwordResetRequest.handler(
  async ({ input, context }) => {
    const result = await requestPasswordReset(context, input.email, { hasApprovedComments })
    return authFlowOutputOf(result, context)
  },
)

const passwordReset = implementForAccess(accountAuthContract, 'public').passwordReset.handler(
  async ({ input, context }) => {
    const result = await resetPasswordWithToken(
      context,
      { token: input.token, password: input.password, purpose: input.purpose },
      safeActionRedirect(input.redirectTo, context),
    )
    return authFlowOutputOf(result, context)
  },
)

export const authRouter = implementForAccess(accountAuthContract, 'public').router({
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

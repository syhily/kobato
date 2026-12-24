import type { AuthFlowOutput } from '@kobato/api/contracts/account/auth'
import type { AuthFlowResult, AuthFlowContext } from '@kobato/server/domains/auth/services/shared'
import type { HandlerContext } from '@kobato/server/http/request-context'

import { AUTH_ACTION_REDIRECT_FALLBACK } from '@kobato/api/contracts/account/auth'
import { safeRedirectPath } from '@kobato/api/floor/utils/safe-url'

export function authFlowContext(context: HandlerContext): AuthFlowContext {
  return {
    db: context.db,
    session: context.session,
    clientAddress: context.clientAddress,
    request: context.request,
  }
}

export function authFlowOutputOf(result: AuthFlowResult, context: HandlerContext): AuthFlowOutput {
  if (result.setCookie !== undefined) {
    context.responseHeaders.append('Set-Cookie', result.setCookie)
  }
  if (result.type === 'redirect') {
    return { type: 'redirect', to: result.to }
  }
  return {
    type: result.type,
    message: result.message,
    ...(result.descriptor === undefined ? {} : { descriptor: result.descriptor }),
  }
}

export function safeActionRedirect(raw: string | null | undefined, context: HandlerContext): string {
  return safeRedirectPath(raw ?? null, AUTH_ACTION_REDIRECT_FALLBACK, context.request.url)
}

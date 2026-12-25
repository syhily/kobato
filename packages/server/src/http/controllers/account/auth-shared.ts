import type { HandlerContext } from '@kobato/server/http/request-context'

import { AUTH_ACTION_REDIRECT_FALLBACK } from '@kobato/api/contracts/account/auth'
import { safeRedirectPath } from '@kobato/api/floor/utils/safe-url'

export function safeActionRedirect(raw: string | null | undefined, context: HandlerContext): string {
  return safeRedirectPath(raw ?? null, AUTH_ACTION_REDIRECT_FALLBACK, context.request.url)
}

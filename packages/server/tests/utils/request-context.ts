import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession, SessionUser } from '@kobato/server/domains/auth/session-storage'
import type { HandlerContext } from '@kobato/server/http/request-context'
import type { LocalizationOverride } from '@kobato/server/tests/utils/lazy-app-accessors'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { extractRequestFacts } from '@kobato/server/http/request/request-facts'
import { lazyAppAccessors } from '@kobato/server/tests/utils/lazy-app-accessors'
import { regularSession } from '@kobato/server/tests/utils/session'

export interface MakeRequestContextOptions {
  request?: Request
  session?: BlogSession
  user?: SessionUser | null
  clientAddress?: string
  db?: Database
  cspNonce?: string
  localization?: LocalizationOverride
  settings?: BlogSettingsBundle | null
  markSessionDirty?: () => void
}

export function makeRequestContext({
  request = new Request('http://localhost/'),
  session = regularSession(),
  user,
  clientAddress = '127.0.0.1',
  db,
  cspNonce = 'test-csp-nonce',
  localization,
  settings,
  markSessionDirty = () => undefined,
}: MakeRequestContextOptions = {}): HandlerContext {
  const resolvedUser = user === undefined ? (unsafeCast<SessionUser | undefined>(session?.data?.user) ?? null) : user
  const accessors = lazyAppAccessors({ localization, settings })
  return {
    request,
    responseHeaders: new Headers(),
    session,
    viewer: resolvedUser,
    clientAddress,
    url: new URL(request.url),
    requestFacts: extractRequestFacts(request),
    db: unsafeCast<Database>(db ?? {}),
    cspNonce,
    get settings() {
      return accessors.settings
    },
    get localization() {
      return accessors.localization
    },
    markSessionDirty,
  }
}

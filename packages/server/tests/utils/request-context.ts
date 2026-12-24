import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'

import type { BlogSession, SessionUser } from '../../src/domains/auth/session-storage'
import type { HandlerContext } from '../../src/http/request-context'
import type { LocalizationOverride } from './lazy-app-accessors'

import { extractRequestFacts } from '../../src/http/request/request-facts'
import { lazyAppAccessors } from './lazy-app-accessors'
import { regularSession } from './session'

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

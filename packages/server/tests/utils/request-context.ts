import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession, SessionUser } from '@kobato/server/domains/identity/types'
import type { HandlerContext } from '@kobato/server/http/request-context'
import type { LocalizationOverride } from '@kobato/server/tests/utils/lazy-app-accessors'

import { extractRequestFacts } from '@kobato/server/http/request/request-facts'
import { createIsolatedRuntime, type AppRuntime } from '@kobato/server/infra/runtime'
import { lazyAppAccessors } from '@kobato/server/tests/utils/lazy-app-accessors'
import { regularSession } from '@kobato/server/tests/utils/session'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { DatabaseSync } from 'node:sqlite'

export interface MakeRequestContextOptions {
  request?: Request
  session?: BlogSession
  user?: SessionUser | null
  clientAddress?: string
  db?: Database
  cspNonce?: string
  localization?: LocalizationOverride
  settings?: BlogSettingsBundle | null
  runtime?: AppRuntime
}

export function makeRequestContext({
  request = new Request('http://localhost/'),
  session = regularSession(),
  user,
  clientAddress = '127.0.0.1',
  db = drizzle.mock(),
  cspNonce = 'test-csp-nonce',
  localization,
  settings,
  runtime,
}: MakeRequestContextOptions = {}): HandlerContext {
  const resolvedUser = user === undefined ? (session.get('user') ?? null) : user
  const accessors = lazyAppAccessors({ localization, settings })
  const rt =
    runtime ??
    createIsolatedRuntime({
      handle: { db, client: new DatabaseSync(':memory:'), path: ':memory:', inMemory: true, closed: false },
      initialSettings: settings ?? accessors.settings,
    })
  return {
    request,
    responseHeaders: new Headers(),
    session,
    viewer: resolvedUser,
    clientAddress,
    url: new URL(request.url),
    requestFacts: extractRequestFacts(request),
    runtime: rt,
    db,
    rateLimits: rt.rateLimits,
    mail: rt.mail,
    storage: rt.storage,
    cspNonce,
    get settings() {
      return accessors.settings
    },
    get localization() {
      return accessors.localization
    },
  }
}

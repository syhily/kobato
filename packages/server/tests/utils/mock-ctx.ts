import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { HandlerContext } from '@kobato/server/http/request-context'
import type { AppRuntime } from '@kobato/server/infra/runtime'
import type { LocalizationOverride } from '@kobato/server/tests/utils/lazy-app-accessors'

import { createSession } from '@kobato/server/domains/identity/session-storage'
import { makeRequestContext } from '@kobato/server/tests/utils/request-context'

export interface MockCtxOptions {
  userId?: string
  role?: 'admin' | 'author' | 'visitor'
  sessionId?: string
  clientAddress?: string
  url?: string
  cookie?: string
  headers?: Record<string, string>
  csrfToken?: string
  db?: Database
  localization?: LocalizationOverride
  settings?: BlogSettingsBundle | null
  runtime?: AppRuntime
}

function contextInput(opts: MockCtxOptions) {
  return {
    request: new Request(opts.url ?? 'http://localhost/rpc', {
      headers: { ...(opts.cookie === undefined ? undefined : { Cookie: opts.cookie }), ...opts.headers },
    }),
    clientAddress: opts.clientAddress ?? '127.0.0.1',
    ...(opts.db === undefined ? {} : { db: opts.db }),
    localization: opts.localization,
    settings: opts.settings,
    runtime: opts.runtime,
  }
}

export function makeAuthedCtx(opts: MockCtxOptions = {}): HandlerContext {
  const sessionUser = {
    id: opts.userId ?? '1',
    name: 'Test User',
    email: 'test@example.com',
    website: null,
    role: opts.role ?? 'admin',
  }
  const session = createSession(opts.sessionId ?? 'session-1', {
    user: sessionUser,
    ...(opts.csrfToken === undefined ? {} : { csrfToken: opts.csrfToken }),
  })
  return makeRequestContext({ ...contextInput(opts), session, user: sessionUser })
}

export function makePublicCtx(opts: MockCtxOptions = {}): HandlerContext {
  const session = createSession(
    opts.sessionId ?? 'session-1',
    opts.csrfToken === undefined ? {} : { csrfToken: opts.csrfToken },
  )
  return makeRequestContext({ ...contextInput(opts), session, user: null })
}

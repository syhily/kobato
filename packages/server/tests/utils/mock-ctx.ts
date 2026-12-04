import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { AppLocalization } from '@kobato/server/floor/settings/app-localization'
import type { HandlerContext } from '@kobato/server/http/orpc-base'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { createLazyAppSnapshot } from '@kobato/server/floor/settings/app-localization'
import { extractRequestFacts } from '@kobato/server/http/request/request-facts'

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
  markSessionDirty?: () => void
}

type LocalizationOverride = Pick<AppLocalization, 'locale' | 'timeZone'> &
  Partial<Pick<AppLocalization, 'timeFormat' | 'revision' | 'revisions'>>

function makeSessionStub(
  user: { id: string; name: string; email: string; website: string | null; role: string } | undefined,
  sessionId: string,
  csrfToken?: string,
) {
  return unsafeCast<HandlerContext['session']>({
    id: sessionId,
    get: (key: string) => {
      if (key === 'user') {
        return user
      }
      if (key === 'csrfToken') {
        return csrfToken
      }
      return undefined
    },
    set: () => undefined,
    unset: () => undefined,
    flash: () => undefined,
  })
}

export function makeAuthedCtx(opts: MockCtxOptions = {}): HandlerContext {
  const sessionUser = {
    id: opts.userId ?? '1',
    name: 'Test User',
    email: 'test@example.com',
    website: null,
    role: opts.role ?? 'admin',
  }
  const request = new Request(opts.url ?? 'http://localhost/rpc', {
    headers: { ...(opts.cookie === undefined ? undefined : { Cookie: opts.cookie }), ...opts.headers },
  })
  const lazySnapshot = createLazyAppSnapshot()
  return {
    request,
    requestFacts: extractRequestFacts(request),
    session: makeSessionStub(sessionUser, opts.sessionId ?? 'session-1', opts.csrfToken),
    viewer: sessionUser,
    clientAddress: opts.clientAddress ?? '127.0.0.1',
    responseHeaders: new Headers(),
    markSessionDirty: opts.markSessionDirty ?? (() => undefined),
    db: opts.db ?? unsafeCast<Database>({}),
    get settings() {
      return opts.settings === undefined ? lazySnapshot().settings : opts.settings
    },
    get localization() {
      if (opts.localization === undefined) {
        return lazySnapshot().localization
      }
      const captured = lazySnapshot().localization
      return {
        locale: opts.localization.locale,
        timeZone: opts.localization.timeZone,
        timeFormat: opts.localization.timeFormat ?? null,
        revision: opts.localization.revision ?? captured.revision,
        revisions: opts.localization.revisions ?? captured.revisions,
      }
    },
  }
}

export function makePublicCtx(opts: MockCtxOptions = {}): HandlerContext {
  const request = new Request(opts.url ?? 'http://localhost/rpc', {
    headers: { ...(opts.cookie === undefined ? undefined : { Cookie: opts.cookie }), ...opts.headers },
  })
  const lazySnapshot = createLazyAppSnapshot()
  return {
    request,
    requestFacts: extractRequestFacts(request),
    session: makeSessionStub(undefined, opts.sessionId ?? 'session-1', opts.csrfToken),
    viewer: null,
    clientAddress: opts.clientAddress ?? '127.0.0.1',
    responseHeaders: new Headers(),
    markSessionDirty: opts.markSessionDirty ?? (() => undefined),
    db: opts.db ?? unsafeCast<Database>({}),
    get settings() {
      return opts.settings === undefined ? lazySnapshot().settings : opts.settings
    },
    get localization() {
      if (opts.localization === undefined) {
        return lazySnapshot().localization
      }
      const captured = lazySnapshot().localization
      return {
        locale: opts.localization.locale,
        timeZone: opts.localization.timeZone,
        timeFormat: opts.localization.timeFormat ?? null,
        revision: opts.localization.revision ?? captured.revision,
        revisions: opts.localization.revisions ?? captured.revisions,
      }
    },
  }
}

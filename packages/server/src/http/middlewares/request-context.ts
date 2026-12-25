import type { Env } from '@kobato/server/http/hono-env'
import type { HandlerContext } from '@kobato/server/http/request-context'

import {
  getClientAddress as resolveClientAddress,
  getDirectRemoteAddress as resolveDirectRemoteAddress,
} from '@kobato/api/client/client-address'
import { isCookieExemptResourcePath } from '@kobato/api/floor/assets/resource-routes'
import {
  buildCsrfCookieHeader,
  CSRF_COOKIE_NAME,
  deriveStatelessCsrfToken,
  ensureCsrfToken,
  isCsrfCookieValue,
  mintCsrfCookieValue,
} from '@kobato/server/domains/identity/csrf'
import { resolveSessionContext } from '@kobato/server/domains/identity/primitives'
import { resolveSessionCookie, SESSION_COOKIE_NAME } from '@kobato/server/domains/identity/session-storage'
import { isPublicReadRpcPath } from '@kobato/server/http/request/public-read-rpc-path'
import { extractRequestFacts } from '@kobato/server/http/request/request-facts'
import { serverConfig } from '@kobato/server/infra/config'
import { parseCookieValue } from '@kobato/server/infra/http/cookie'
import { getLogger } from '@kobato/server/infra/logger'
import { requireProductionRuntime, type AppRuntime } from '@kobato/server/infra/runtime'
import { createLazyAppSnapshot } from '@kobato/server/infra/settings-holder'
import { defineMiddleware } from 'hono/handler'
import { randomBytes } from 'node:crypto'

interface DerivedRequest {
  requestContext: HandlerContext
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export interface RequestContextPorts {
  resolveSession?: (
    db: HandlerContext['db'],
    request: Request,
    settings: HandlerContext['settings'],
  ) => ReturnType<typeof resolveSessionContext>
  clientAddress?: (request: Request, directIp: string | undefined, trustedProxies: readonly string[]) => string
  directRemoteAddress?: (context: { env?: unknown }) => string | undefined
}

async function deriveRequestContext(input: {
  request: Request
  directRemoteAddress: string | undefined
  runtime?: AppRuntime
  ports?: RequestContextPorts
}): Promise<DerivedRequest> {
  const { request, ports } = input
  const runtime = input.runtime ?? requireProductionRuntime()
  const db = runtime.db

  const rawUrl = new URL(request.url)
  const appSnapshot = createLazyAppSnapshot(runtime.settingsStore)
  const sessionCtx = await (ports?.resolveSession ?? ((d, r, s) => resolveSessionContext(d, r, s)))(
    db,
    request,
    appSnapshot().settings,
  )
  if (sessionCtx.dirty) {
    sessionCtx.session.touch()
  }
  const requestContext: HandlerContext = {
    request,
    responseHeaders: new Headers(),
    session: sessionCtx.session,
    viewer: sessionCtx.user ?? null,
    clientAddress: (ports?.clientAddress ?? ((r, ip, tp) => resolveClientAddress(r, ip, tp)))(
      request,
      input.directRemoteAddress,
      serverConfig.security.trustedProxies,
    ),
    url: rawUrl,
    requestFacts: extractRequestFacts(request),
    runtime,
    db,
    rateLimits: runtime.rateLimits,
    mail: runtime.mail,
    storage: runtime.storage,
    cspNonce: randomBytes(16).toString('base64'),
    get settings() {
      return appSnapshot().settings
    },
    get localization() {
      return appSnapshot().localization
    },
  }
  return { requestContext }
}

interface RequestContextMiddlewareOptions {
  cookieExemptPrefixes?: readonly string[]
  runtime?: AppRuntime
  ports?: RequestContextPorts
}

export function createRequestContextMiddleware(options: RequestContextMiddlewareOptions = {}) {
  const cookieExemptPrefixes = options.cookieExemptPrefixes ?? []
  const isCookieExemptPath = (pathname: string): boolean =>
    isCookieExemptResourcePath(pathname) || cookieExemptPrefixes.some((prefix) => pathname.startsWith(prefix))
  const explicitRuntime = options.runtime
  const ports = options.ports
  const directRemoteAddressOf =
    ports?.directRemoteAddress ?? ((ctx: { env?: unknown }) => resolveDirectRemoteAddress(ctx))
  return defineMiddleware<Env>(async (c, next) => {
    const derived = await deriveRequestContext({
      request: c.req.raw,
      directRemoteAddress: directRemoteAddressOf(c),
      runtime: explicitRuntime,
      ports,
    })
    const { requestContext } = derived

    const cookieHeader = c.req.raw.headers.get('cookie')
    let csrfCookieToSet: string | null = null
    const sessionCookieValue = parseCookieValue(cookieHeader ?? '', SESSION_COOKIE_NAME)
    if (sessionCookieValue) {
      const tokenBefore = requestContext.session.get('csrfToken')
      ensureCsrfToken(requestContext.session)
      if (tokenBefore !== requestContext.session.get('csrfToken')) {
        requestContext.session.touch()
      }
    } else {
      const csrfCookie = parseCookieValue(cookieHeader ?? '', CSRF_COOKIE_NAME)
      if (csrfCookie !== null && isCsrfCookieValue(csrfCookie)) {
        requestContext.session.cacheCsrfToken(deriveStatelessCsrfToken(csrfCookie))
      } else if (
        (SAFE_METHODS.has(c.req.method) && !isCookieExemptPath(c.req.path)) ||
        isPublicReadRpcPath(c.req.path)
      ) {
        const fresh = mintCsrfCookieValue()
        requestContext.session.cacheCsrfToken(deriveStatelessCsrfToken(fresh))
        csrfCookieToSet = buildCsrfCookieHeader(fresh)
      }
    }

    c.set('requestContext', requestContext)

    await next()

    if (csrfCookieToSet !== null) {
      c.header('Set-Cookie', csrfCookieToSet, { append: true })
    }

    try {
      const setCookie = await resolveSessionCookie(requestContext.db, requestContext.session, requestContext.settings)
      const routeTookOver = c.res.headers.getSetCookie().some((v) => v.startsWith(`${SESSION_COOKIE_NAME}=`))
      if (setCookie !== null && !routeTookOver) {
        c.header('Set-Cookie', setCookie, { append: true })
      }
    } catch (cookieError) {
      getLogger('http.session').warn('Failed to commit session cookie', { error: cookieError })
    }
  })
}

export const requestContextMiddleware = createRequestContextMiddleware()

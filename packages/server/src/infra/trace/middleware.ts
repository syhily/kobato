import type { Span } from '@kobato/server/infra/trace/facade'
import type { Context, MiddlewareHandler } from 'hono'

import { isTraceActive, runInSpan, startSpan } from '@kobato/server/infra/trace/facade'
import { addHttpServerActive, recordHttpServer } from '@kobato/server/infra/trace/metrics'
import { takeRoutePattern } from '@kobato/server/infra/trace/route-registry'
import { isSelfTelemetryPath } from '@kobato/server/infra/trace/self-telemetry-paths'
import { matchedRoutes } from 'hono/route'

const REACT_ROUTER_ROUTE = 'react_router'

function isCatchAllRoute(path: string): boolean {
  return path === '' || path === '*' || path === '/*' || path === '/'
}

function trackRespondingRoute(c: Context): () => string {
  const req = c.req
  let current = req.routeIndex
  let deepest = current
  Object.defineProperty(req, 'routeIndex', {
    get: () => current,
    set: (index: number) => {
      current = index
      deepest = Math.max(deepest, index)
    },
  })
  return () => matchedRoutes(c).at(deepest)?.path ?? ''
}

function resolveRouteTemplate(c: Context, respondingRoute: string): string {
  const reactRouterPattern = takeRoutePattern(c.req.raw)
  if (reactRouterPattern !== undefined) {
    return reactRouterPattern
  }
  return isCatchAllRoute(respondingRoute) ? REACT_ROUTER_ROUTE : respondingRoute
}

interface RequestOutcome {
  route: string
  status: number
}

function recordResponse(span: Span, c: Context, respondingRoute: () => string): RequestOutcome {
  const status = c.res.status
  const route = resolveRouteTemplate(c, respondingRoute())
  span.setAttributes({
    'http.request.method': c.req.method,
    'http.route': route,
    'http.response.status_code': status,
  })
  if (status >= 500) {
    span.setAttribute('error.category', `http_${status}`)
    span.setStatus('error')
  } else {
    span.setStatus('ok')
  }
  return { route, status }
}

function recordThrown(span: Span, c: Context, error: unknown, respondingRoute: () => string): RequestOutcome {
  const route = resolveRouteTemplate(c, respondingRoute())
  span.setAttributes({
    'http.request.method': c.req.method,
    'http.route': route,
  })
  if (error instanceof Response) {
    span.setAttribute('http.response.status_code', error.status)
    span.setStatus(error.status >= 500 ? 'error' : 'ok')
    if (error.status >= 500) {
      span.setAttribute('error.category', `http_${error.status}`)
    }
    return { route, status: error.status }
  }
  span.recordError(error)
  span.setStatus('error')
  return { route, status: 500 }
}

export function devTraceRequestMiddleware(): MiddlewareHandler {
  return async (c, next) => {
    if (!isTraceActive()) {
      await next()
      return
    }
    if (isSelfTelemetryPath(c.req.path)) {
      await next()
      return
    }

    const startedAt = performance.now()
    addHttpServerActive(c.req.method, 1)
    const span = startSpan('http.server', {
      kind: 'server',
      traceContext: {
        traceparent: c.req.header('traceparent'),
        tracestate: c.req.header('tracestate'),
      },
    })

    const respondingRoute = trackRespondingRoute(c)

    return runInSpan(span, async () => {
      let outcome: RequestOutcome | null = null
      try {
        await next()
        outcome = recordResponse(span, c, respondingRoute)
      } catch (error) {
        outcome = recordThrown(span, c, error, respondingRoute)
        throw error
      } finally {
        span.end()
        addHttpServerActive(c.req.method, -1)
        if (outcome !== null) {
          recordHttpServer(c.req.method, outcome.route, outcome.status, performance.now() - startedAt)
        }
      }
    })
  }
}

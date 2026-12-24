import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Span, TraceDelegate } from '../../../../../src/infra/trace/facade'

import { __resetTraceFacadeForTests, installTraceDelegate } from '../../../../../src/infra/trace/facade'
import { devTraceRequestMiddleware } from '../../../../../src/infra/trace/middleware'

function recordingDelegate(): { delegate: TraceDelegate; spans: Array<Record<string, unknown>> } {
  const spans: Array<Record<string, unknown>> = []
  const delegate: TraceDelegate = {
    startSpan: () => {
      const attributes: Record<string, unknown> = {}
      spans.push(attributes)
      const span: Span = {
        traceId: 'a'.repeat(32),
        spanId: 'b'.repeat(16),
        setAttribute: (key, value) => {
          attributes[key] = value
        },
        setAttributes: (values) => {
          Object.assign(attributes, values)
        },
        setStatus: () => undefined,
        recordError: () => undefined,
        end: () => undefined,
      }
      return span
    },
    runInSpan: (_span, fn) => fn(),
    activeTraceIds: () => null,
  }
  return { delegate, spans }
}

function buildApp(): Hono {
  const app = new Hono()
  app.use(devTraceRequestMiddleware())
  app.use('/rpc/*', async (_c, next) => {
    await next()
  })
  app.use('/rpc/*', async (c) => c.text('rpc'))
  app.get('/health', (c) => c.text('ok'))
  app.all('/assets/*', (c) => c.body(null, 404))
  app.on(['GET', 'HEAD'], '/admin/assets/*', (c) => c.text('asset'))
  app.on(['GET', 'HEAD'], '/admin', (c) => c.text('spa'))
  app.on(['GET', 'HEAD'], '/admin/*', (c) => c.text('spa'))
  app.all('*', (c) => c.body(null, 404))
  return app
}

let spans: Array<Record<string, unknown>>

beforeEach(() => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('PROD', false)
  __resetTraceFacadeForTests()
  const recorded = recordingDelegate()
  installTraceDelegate(recorded.delegate)
  spans = recorded.spans
})

afterEach(() => {
  __resetTraceFacadeForTests()
  vi.unstubAllEnvs()
})

describe('trace middleware — http.route label', () => {
  it.each([
    ['POST', '/rpc/public/content/bootstrap', 200, '/rpc/*'],
    ['GET', '/assets/app.js', 404, '/assets/*'],
    ['GET', '/admin/assets/entry-abc.js', 200, '/admin/assets/*'],
    ['GET', '/admin', 200, '/admin'],
    ['HEAD', '/admin', 200, '/admin'],
    ['GET', '/admin/posts', 200, '/admin/*'],
    ['GET', '/nowhere', 404, 'react_router'],
  ])('labels %s %s as %s', async (method, path, status, route) => {
    await buildApp().request(path, { method })
    expect(spans).toHaveLength(1)
    expect(spans[0]).toMatchObject({
      'http.request.method': method,
      'http.route': route,
      'http.response.status_code': status,
    })
  })

  it('does not open a span for self telemetry paths', async () => {
    await buildApp().request('/health')
    expect(spans).toHaveLength(0)
  })
})

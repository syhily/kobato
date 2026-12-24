import type { Env } from '@kobato/server/http/hono-env'

import { onErrorHandler } from '@kobato/server/http/errors'
import { createPublicResourcesApp } from '@kobato/server/http/public-resources'
import { makeAuthedCtx, makePublicCtx, type MockCtxOptions } from '@kobato/server/tests/utils/mock-ctx'
import { Hono } from 'hono'

export interface ResourceHttpRequestOptions extends MockCtxOptions {
  headers?: Record<string, string>
  viewer?: 'author' | 'admin' | 'visitor' | 'anonymous'
  method?: 'GET' | 'HEAD'
}

export async function requestResource(target: string, options: ResourceHttpRequestOptions = {}): Promise<Response> {
  const viewerKind = options.viewer ?? 'anonymous'
  const context = viewerKind === 'anonymous' ? makePublicCtx(options) : makeAuthedCtx({ ...options, role: viewerKind })
  const url = target.startsWith('http') ? target : `http://localhost${target}`

  const app = new Hono<Env>()
  app.use('*', async (c, next) => {
    c.set('requestContext', context)
    await next()
  })
  app.onError(onErrorHandler)
  app.route('/', createPublicResourcesApp())
  return app.request(url, {
    method: options.method ?? 'GET',
    headers: options.headers ?? {},
  })
}

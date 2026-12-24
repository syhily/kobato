import type { Context, Hono } from 'hono'

import { siteUsesHttps } from '@kobato/api/floor/settings/csp'
import { pinoLogger } from 'hono-pino'
import { compress } from 'hono/compress'
import { requestId } from 'hono/request-id'
import { secureHeaders } from 'hono/secure-headers'

import type { Env } from './hono-env'

import { getBlogSettingsBundleSync } from '../floor/settings/snapshot'
import { root } from '../infra/logger'
import { sanitizeReqHeaders, resBindings } from '../infra/logger/sanitizer'
import { devTraceRequestMiddleware } from '../infra/trace/middleware'
import { createApiApp } from './app'
import { onErrorHandler } from './errors'
import { corsMiddleware } from './middlewares/cors'
import { honoInstallGateMiddleware, type InstallGatePolicy } from './middlewares/install-gate'
import { createRequestContextMiddleware } from './middlewares/request-context'
import { requestTimeout } from './middlewares/request-timeout'
import { trailingSlashNormaliser } from './middlewares/trailing-slash'
import { trustProxy } from './middlewares/trust-proxy'
import { tusResponseMiddleware } from './middlewares/tus-response'
import { honoWpDecoyMiddleware } from './middlewares/wp-decoy'
import { readyHandler } from './ready'

export interface KobatoPipelineOptions {
  installGate?: InstallGatePolicy
  cookieExemptPrefixes?: readonly string[]
}

export function configureMiddleware(app: Hono<Env>, options: KobatoPipelineOptions = {}): void {
  app.onError(onErrorHandler)
  app.use(trustProxy)
  app.use(requestId())
  app.use(devTraceRequestMiddleware())
  app.use(compress())
  app.use(async (c, next) => {
    await next()
    if (siteUsesHttps(getBlogSettingsBundleSync())) {
      c.res.headers.set('Strict-Transport-Security', 'max-age=15552000; includeSubDomains')
    }
  })

  app.use(
    secureHeaders({
      strictTransportSecurity: false,
      overwrite: false,
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: import.meta.env.DEV ? ["'self'", "'unsafe-inline'"] : ["'self'"],
        workerSrc: ["'self'", 'blob:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    }),
  )
  app.use(tusResponseMiddleware())
  app.use(corsMiddleware())
  app.use(
    pinoLogger({
      pino: root,
      http: {
        onReqBindings: (c: Context<Env>) => ({
          requestId: c.var.requestId,
          req: {
            url: c.req.path,
            method: c.req.method,
            headers: sanitizeReqHeaders(c.req.header()),
          },
        }),
        onResBindings: resBindings,
      },
    }),
  )
  app.use(trailingSlashNormaliser)
  app.use(honoWpDecoyMiddleware)
  app.use(requestTimeout())
  app.use(createRequestContextMiddleware({ cookieExemptPrefixes: options.cookieExemptPrefixes }))
  app.use(honoInstallGateMiddleware(options.installGate))

  app.get('/health', (c) => c.json({ status: 'ok' }))
  app.get('/ready', readyHandler)

  app.route('/', createApiApp())

  app.all('/assets/*', (c) => c.body(null, 404))
}

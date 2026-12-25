import type { ServerType } from '@hono/node-server'
import type { Env } from '@kobato/server/http/hono-env'
import type { InstallGatePolicy } from '@kobato/server/http/middlewares/install-gate'

import { configureMiddleware } from '@kobato/server/http/middleware-pipeline'
import { listenHono } from '@kobato/server/infra/http/listener'
import { root } from '@kobato/server/infra/logger'
import { Hono } from 'hono'

export interface KobatoAppOptions {
  mount?: (app: Hono<Env>) => void
  installGate?: InstallGatePolicy
  cookieExemptPrefixes?: readonly string[]
}

export function createKobatoApp(options: KobatoAppOptions = {}): Hono<Env> {
  const app = new Hono<Env>()
  configureMiddleware(app, { installGate: options.installGate, cookieExemptPrefixes: options.cookieExemptPrefixes })
  options.mount?.(app)
  return app
}

export function listenKobato(app: Hono<Env>, options: { port?: number } = {}): ServerType {
  return listenHono({
    app,
    port: options.port,
    onListening: (info) => {
      root.info({ port: info.port }, '🚀 Backend server started')
      root.info({ url: `http://127.0.0.1:${info.port}` }, '🌍 Local server URL')
    },
  })
}

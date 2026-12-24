import type { ServerType } from '@hono/node-server'

import { Hono } from 'hono'

import type { Env } from './hono-env'
import type { InstallGatePolicy } from './middlewares/install-gate'

import { listenHono } from '../infra/http/listener'
import { root } from '../infra/logger'
import { configureMiddleware } from './middleware-pipeline'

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

export function listenKobato(app: Hono<Env>): ServerType {
  return listenHono({
    app,
    onListening: (info) => {
      root.info({ port: info.port }, '🚀 Backend server started')
      root.info({ url: `http://127.0.0.1:${info.port}` }, '🌍 Local server URL')
    },
  })
}

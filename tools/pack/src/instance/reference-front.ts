import type { ServerType } from '@hono/node-server'

import { serve } from '@hono/node-server'
import { createKobatoHono } from '@kobato/sdk/server/create-kobato-hono'
import { Hono } from 'hono'

export interface ReferenceFrontOptions {
  kobatoOrigin: string
  kobatoRpcUrl: string
  port: number
}

export interface RunningReferenceFront {
  server: ServerType
  port: number
  origin: string
}

export const REFERENCE_FRONT_DOCUMENT = 'kobato sdk reference front'

export function startReferenceFront(options: ReferenceFrontOptions): RunningReferenceFront {
  const app = new Hono()
  const kobato = createKobatoHono({
    kobatoOrigin: options.kobatoOrigin,
    kobatoRpcUrl: options.kobatoRpcUrl,
    requestTimeoutMs: 30_000,
    trustedProxies: [],
    getLogger: () => ({ error: () => undefined }),
  })
  app.use(kobato.schemeFix)
  app.use(kobato.forwardKobatoFamilies)
  app.use(kobato.rumIntakeRelay)
  app.use(kobato.webmentionReceive)
  app.get('/', (c) => c.text(REFERENCE_FRONT_DOCUMENT))
  app.all('*', (c) => c.body(null, 404))
  const server = serve({
    fetch: app.fetch,
    hostname: '127.0.0.1',
    port: options.port,
    overrideGlobalObjects: false,
  })
  return { server, port: options.port, origin: `http://127.0.0.1:${options.port}` }
}

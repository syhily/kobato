import type { BlankEnv } from 'hono/types'

import { serveStatic } from '@hono/node-server/serve-static'
import { buildCspHeader, siteUsesHttps } from '@kobato/api/floor/settings/csp'
import { getBlogSettingsBundleSync } from '@kobato/server/floor/settings/snapshot'
import { cache } from '@kobato/server/http/middlewares/cache'
import { Hono } from 'hono'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createSpaShellHandler } from '@/server/workspace/spa-shell'

const ASSET_CACHE_SECONDS = 60 * 60 * 24 * 365

type WorkspaceEnv = BlankEnv & {
  Variables: {
    requestContext?: {
      cspNonce?: string
    }
  }
}

export const WORKSPACE_INSTALL_GATE_POLICY = {
  exemptPaths: ['/admin/signin', '/admin/setup'],
  exemptPrefixes: ['/admin/assets/'],
  redirect: '/admin/setup',
} as const

export const WORKSPACE_COOKIE_EXEMPT_PREFIXES = ['/admin/assets/'] as const

export function createKobatoWorkspaceApp<E extends WorkspaceEnv>(assetsRoot: string): Hono<E> {
  const app = new Hono<E>()

  const shell = createSpaShellHandler({
    loadHtml: () => readFileSync(join(assetsRoot, 'index.html'), 'utf8'),
    buildCsp: (nonce) => buildCspHeader({ bundle: getBlogSettingsBundleSync(), nonce, isDev: import.meta.env.DEV }),
    isHttps: () => siteUsesHttps(getBlogSettingsBundleSync()),
  })

  app.on(
    ['GET', 'HEAD'],
    '/admin/assets/*',
    cache(ASSET_CACHE_SECONDS),
    serveStatic({
      root: assetsRoot,
      rewriteRequestPath: (path) => path.replace(/^\/admin/, ''),
    }),
  )
  app.all('/admin/assets/*', (c) => c.body(null, 404))

  app.on(['GET', 'HEAD'], '/admin', shell)
  app.on(['GET', 'HEAD'], '/admin/*', shell)
  app.on(['GET', 'HEAD'], '/editor/*', shell)

  app.all('*', (c) => c.body(null, 404))

  return app
}

import type { Env } from '@kobato/server/http/hono-env'

import { trailingSlashRedirectTarget } from '@kobato/api/floor/utils/trailing-slash'
import { defineMiddleware } from 'hono/handler'

const SKIP_EXACT = ['/health', '/ready'] as const
const SKIP_PREFIXES = ['/rpc/'] as const

export const trailingSlashNormaliser = defineMiddleware<Env>(async (c, next) => {
  const location = trailingSlashRedirectTarget(c.req.path, new URL(c.req.url).search, c.req.method, {
    skipExact: SKIP_EXACT,
    skipPrefixes: SKIP_PREFIXES,
  })
  if (location !== null) {
    return c.redirect(location, 301)
  }
  await next()
})

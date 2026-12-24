import type { TrailingSlashPolicy } from '@kobato/api/floor/utils/trailing-slash'

import { trailingSlashRedirectTarget } from '@kobato/api/floor/utils/trailing-slash'
import { defineMiddleware } from 'hono/handler'

export function createTrailingSlashNormaliser(policy: TrailingSlashPolicy = {}) {
  return defineMiddleware(async (c, next) => {
    const location = trailingSlashRedirectTarget(c.req.path, new URL(c.req.url).search, c.req.method, policy)
    if (location !== null) {
      return c.redirect(location, 301)
    }
    await next()
  })
}

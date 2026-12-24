import type { Env } from '@kobato/server/http/hono-env'

import { isWordPressDecoyPath, NOT_WORDPRESS_STATUS_TEXT } from '@kobato/api/floor/utils/wp-decoy'
import { defineMiddleware } from 'hono/handler'

export const honoWpDecoyMiddleware = defineMiddleware<Env>(async (c, next) => {
  if (isWordPressDecoyPath(c.req.path)) {
    return c.text(NOT_WORDPRESS_STATUS_TEXT, {
      status: 404,
      statusText: NOT_WORDPRESS_STATUS_TEXT,
    })
  }
  await next()
})

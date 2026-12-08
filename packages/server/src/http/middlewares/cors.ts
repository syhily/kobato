import type { Env } from '@kobato/server/http/hono-env'
import type { MiddlewareHandler } from 'hono'

import { getBlogSettingsBundleSync } from '@kobato/server/floor/settings/snapshot'
import { cors } from 'hono/cors'

export function corsMiddleware(): MiddlewareHandler<Env> {
  const handler = cors({
    origin: (origin) => {
      const settings = getBlogSettingsBundleSync()?.security
      if (!settings || settings.cors.origins.length === 0) {
        return ''
      }
      return settings.cors.origins.filter((o) => o.length > 0).includes(origin ?? '') ? (origin ?? '') : ''
    },
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'],
    allowHeaders: [
      'Content-Type',
      'Authorization',
      'X-Request-Id',
      'X-CSRF-Token',
      'Tus-Resumable',
      'Upload-Offset',
      'Upload-Length',
      'Upload-Metadata',
    ],
    exposeHeaders: [
      'Location',
      'Upload-Offset',
      'Upload-Length',
      'Upload-Expires',
      'X-Kobato-Upload-Chunk-Size',
      'Tus-Resumable',
      'Tus-Version',
      'Tus-Extension',
      'Tus-Max-Size',
    ],
    maxAge: 86400,
    credentials: true,
  })

  return async (c, next) => {
    const settings = getBlogSettingsBundleSync()?.security
    if (!settings || !settings.cors.enabled) {
      return next()
    }
    return handler(c, next)
  }
}

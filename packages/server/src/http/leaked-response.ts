import type { Context } from 'hono'

import { getLogger } from '@kobato/server/infra/logger'

const leakedResponseLog = getLogger('http.leaked-response')

export function recoverLeakedResponse(err: Error, c: Context): Response | undefined {
  const leaked = err.cause
  if (err.message !== '' || !(leaked instanceof Response)) {
    return undefined
  }
  leakedResponseLog.warn('leaked-response', {
    path: new URL(c.req.url).pathname,
    status: leaked.status,
    statusText: leaked.statusText,
  })
  return leaked
}

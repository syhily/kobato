import type { KobatoHonoOptions } from '@kobato/hono/options'
import type { BlankEnv, MiddlewareHandler } from 'hono/types'

import { createForwardKobatoFamilies } from '@kobato/hono/forward'
import { createRumIntakeRelay } from '@kobato/hono/rum-intake'
import { createSchemeFix } from '@kobato/hono/scheme-fix'
import { getDirectRemoteAddress, visitorAddress } from '@kobato/hono/visitor-address'
import { createWebmentionReceive } from '@kobato/hono/webmention-receive'

export interface KobatoHono<E extends BlankEnv = BlankEnv> {
  schemeFix: MiddlewareHandler<E>
  forwardKobatoFamilies: MiddlewareHandler<E>
  rumIntakeRelay: MiddlewareHandler<E>
  webmentionReceive: MiddlewareHandler<E>
  visitorAddress: (request: Request, directPeer: string | undefined) => string | undefined
  getDirectRemoteAddress: (c: { env: unknown }) => string | undefined
}

export function createKobatoHono<E extends BlankEnv = BlankEnv>(options: KobatoHonoOptions): KobatoHono<E> {
  return {
    schemeFix: createSchemeFix(options),
    forwardKobatoFamilies: createForwardKobatoFamilies(options),
    rumIntakeRelay: createRumIntakeRelay(options),
    webmentionReceive: createWebmentionReceive(options),
    visitorAddress: (request, directPeer) => visitorAddress(request, directPeer, options.trustedProxies),
    getDirectRemoteAddress,
  }
}

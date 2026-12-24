import type { KobatoHonoOptions } from '@kobato/sdk/options'
import type { BlankEnv, MiddlewareHandler } from 'hono/types'

import { getDirectRemoteAddress, visitorAddress } from '@kobato/api/client/client-address'
import { createForwardKobatoFamilies } from '@kobato/sdk/forward'
import { createRumIntakeRelay } from '@kobato/sdk/rum-intake'
import { createSchemeFix } from '@kobato/sdk/scheme-fix'
import { createWebmentionReceive } from '@kobato/sdk/webmention-receive'

export interface KobatoHono<E extends BlankEnv = BlankEnv> {
  schemeFix: MiddlewareHandler<E>
  forwardKobatoFamilies: MiddlewareHandler<E>
  rumIntakeRelay: MiddlewareHandler<E>
  webmentionReceive: MiddlewareHandler<E>
  visitorAddress: (request: Request, directPeer: string | undefined) => string | undefined
  getDirectRemoteAddress: (c: { env?: unknown }) => string | undefined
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

import type { KobatoPerimeterOptions } from '@kobato/perimeter/options'
import type { BlankEnv, MiddlewareHandler } from 'hono/types'

import { createForwardKobatoFamilies } from '@kobato/perimeter/forward'
import { createRumIntakeRelay } from '@kobato/perimeter/rum-intake'
import { createSchemeFix } from '@kobato/perimeter/scheme-fix'
import { getDirectRemoteAddress, visitorAddress } from '@kobato/perimeter/visitor-address'
import { createWebmentionReceive } from '@kobato/perimeter/webmention-receive'

export interface KobatoPerimeter<E extends BlankEnv = BlankEnv> {
  schemeFix: MiddlewareHandler<E>
  forwardKobatoFamilies: MiddlewareHandler<E>
  rumIntakeRelay: MiddlewareHandler<E>
  webmentionReceive: MiddlewareHandler<E>
  visitorAddress: (request: Request, directPeer: string | undefined) => string | undefined
  getDirectRemoteAddress: (c: { env: unknown }) => string | undefined
}

export function createKobatoPerimeter<E extends BlankEnv = BlankEnv>(
  options: KobatoPerimeterOptions,
): KobatoPerimeter<E> {
  return {
    schemeFix: createSchemeFix(options),
    forwardKobatoFamilies: createForwardKobatoFamilies(options),
    rumIntakeRelay: createRumIntakeRelay(options),
    webmentionReceive: createWebmentionReceive(options),
    visitorAddress: (request, directPeer) => visitorAddress(request, directPeer, options.trustedProxies),
    getDirectRemoteAddress,
  }
}

import type { BlankEnv, MiddlewareHandler } from 'hono/types'

import { getDirectRemoteAddress, visitorAddress } from '@kobato/api/client/client-address'

import type { KobatoHonoOptions } from './options'

import { createForwardKobatoFamilies } from './forward'
import { createRumIntakeRelay } from './rum-intake'
import { createSchemeFix } from './scheme-fix'
import { createWebmentionReceive } from './webmention-receive'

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

import type { TrailingSlashPolicy } from '@kobato/api/floor/utils/trailing-slash'
import type { KobatoHonoOptions } from '@kobato/sdk/server/options'
import type { BlankEnv, MiddlewareHandler } from 'hono/types'

import { getDirectRemoteAddress, visitorAddress } from '@kobato/api/client/client-address'
import { createForwardKobatoFamilies } from '@kobato/sdk/server/forward'
import { createRumIntakeRelay } from '@kobato/sdk/server/rum-intake'
import { createSchemeFix } from '@kobato/sdk/server/scheme-fix'
import { createTrailingSlashNormaliser } from '@kobato/sdk/server/trailing-slash'
import { createWebmentionReceive } from '@kobato/sdk/server/webmention-receive'
import { wpDecoyMiddleware } from '@kobato/sdk/server/wp-decoy'

export interface KobatoHono<E extends BlankEnv = BlankEnv> {
  schemeFix: MiddlewareHandler<E>
  forwardKobatoFamilies: MiddlewareHandler<E>
  rumIntakeRelay: MiddlewareHandler<E>
  webmentionReceive: MiddlewareHandler<E>
  wpDecoy: MiddlewareHandler<E>
  trailingSlashNormaliser: (policy?: TrailingSlashPolicy) => MiddlewareHandler<E>
  visitorAddress: (request: Request, directPeer: string | undefined) => string | undefined
  getDirectRemoteAddress: (c: { env?: unknown }) => string | undefined
}

export function createKobatoHono<E extends BlankEnv = BlankEnv>(options: KobatoHonoOptions): KobatoHono<E> {
  return {
    schemeFix: createSchemeFix(options),
    forwardKobatoFamilies: createForwardKobatoFamilies(options),
    rumIntakeRelay: createRumIntakeRelay(options),
    webmentionReceive: createWebmentionReceive(options),
    wpDecoy: wpDecoyMiddleware,
    trailingSlashNormaliser: (policy) => createTrailingSlashNormaliser(policy),
    visitorAddress: (request, directPeer) => visitorAddress(request, directPeer, options.trustedProxies),
    getDirectRemoteAddress,
  }
}

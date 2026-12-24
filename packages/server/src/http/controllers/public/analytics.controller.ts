import { publicAnalyticsContract } from '@kobato/api/rpc/public/analytics'

import { pushDeviceEnvBeacon } from '../../../domains/analytics/services/env-beacon'
import { tryDeviceEnvBeaconRateLimit } from '../../../infra/rate-limit'
import { implementPublic, localizedOrpcError } from '../../orpc-base'

const impl = implementPublic(publicAnalyticsContract).use(async ({ context, next }) => {
  const limited = await tryDeviceEnvBeaconRateLimit(context.clientAddress)
  if (limited.exceeded) {
    throw localizedOrpcError(context, 'TOO_MANY_REQUESTS', 'error.api.rateLimited')
  }
  return next({})
})

const recordDeviceEnv = impl.recordDeviceEnv.handler(({ input }) => {
  pushDeviceEnvBeacon(input)
  return { accepted: true as const }
})

export const publicAnalyticsRouter = impl.router({ recordDeviceEnv })

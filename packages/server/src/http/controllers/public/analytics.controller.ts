import { publicAnalyticsContract } from '@kobato/api/rpc/public/analytics'
import { pushDeviceEnvBeacon } from '@kobato/server/domains/analytics/env-beacon'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { tryDeviceEnvBeaconRateLimit } from '@kobato/server/infra/rate-limit'

const impl = implementForAccess(publicAnalyticsContract, 'public').use(async ({ context, next }) => {
  const limited = await tryDeviceEnvBeaconRateLimit(context.clientAddress)
  if (limited.exceeded) {
    throw new DomainError('TOO_MANY_REQUESTS', descriptorFor('error.api.rateLimited'))
  }
  return next({})
})

const recordDeviceEnv = impl.recordDeviceEnv.handler(({ input }) => {
  pushDeviceEnvBeacon(input)
  return { accepted: true as const }
})

export const publicAnalyticsRouter = impl.router({ recordDeviceEnv })

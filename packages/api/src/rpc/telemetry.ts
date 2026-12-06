import { analyticsContract } from '@kobato/api/rpc/admin/analytics'
import { rpcPathsForMetaFlagIn } from '@kobato/api/rpc/metadata-from-contract'
import { publicAnalyticsContract } from '@kobato/api/rpc/public/analytics'
import { publicObservabilityContract } from '@kobato/api/rpc/public/observability'

function excludedPaths(contract: Record<string, unknown>, prefix: string): string[] {
  return [...rpcPathsForMetaFlagIn(contract, 'telemetryExcluded')].map((path) =>
    path.replace('/rpc/', `/rpc${prefix}/`),
  )
}

export const TELEMETRY_EXCLUDED_RPC_PATHS: ReadonlySet<string> = new Set([
  ...excludedPaths(publicAnalyticsContract, '/public/analytics'),
  ...excludedPaths(publicObservabilityContract, '/public/observability'),
  ...excludedPaths(analyticsContract, '/admin/analytics'),
])

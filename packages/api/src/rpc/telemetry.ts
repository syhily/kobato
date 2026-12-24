import { analyticsContract } from './admin/analytics'
import { rpcPathsForMetaFlagIn } from './metadata-from-contract'
import { publicAnalyticsContract } from './public/analytics'
import { publicObservabilityContract } from './public/observability'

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

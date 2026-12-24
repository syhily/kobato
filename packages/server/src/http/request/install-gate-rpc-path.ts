import { apiContract } from '@kobato/api/contract'
import { rpcPathsForMetaFlag } from '@kobato/api/rpc/metadata'

const exemptPaths = rpcPathsForMetaFlag('installGateExempt', apiContract)

export function isInstallGateExemptRpcPath(pathname: string): boolean {
  return exemptPaths.has(pathname)
}

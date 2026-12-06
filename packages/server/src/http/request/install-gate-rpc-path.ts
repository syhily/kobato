import { rpcPathsForMetaFlag } from '@kobato/api/rpc/metadata'

const exemptPaths = rpcPathsForMetaFlag('installGateExempt')

export function isInstallGateExemptRpcPath(pathname: string): boolean {
  return exemptPaths.has(pathname)
}

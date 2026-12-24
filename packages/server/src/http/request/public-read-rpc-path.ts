import { apiContract } from '@kobato/api/contract'
import { rpcPathsForMetaFlag } from '@kobato/api/rpc/metadata'

const exemptPaths = rpcPathsForMetaFlag('publicRead', apiContract)

export function isPublicReadRpcPath(pathname: string): boolean {
  return exemptPaths.has(pathname)
}

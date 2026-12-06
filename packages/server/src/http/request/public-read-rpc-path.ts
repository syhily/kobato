import { rpcPathsForMetaFlag } from '@kobato/api/rpc/metadata'

const exemptPaths = rpcPathsForMetaFlag('publicRead')

export function isPublicReadRpcPath(pathname: string): boolean {
  return exemptPaths.has(pathname)
}

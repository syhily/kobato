import type { RpcProcedureMeta } from '@kobato/api/rpc/define-procedure'

import { apiContract } from '@kobato/api/contract'
import {
  collectRpcMetadataFromContracts,
  rpcPathsForMetaFlagIn,
  type RpcProcedureTrueFlagKey,
} from '@kobato/api/rpc/metadata-from-contract'

export function collectRpcMetadata<T>(
  select: (meta: RpcProcedureMeta | undefined, path: string) => T | undefined,
): T[] {
  return collectRpcMetadataFromContracts(apiContract, select)
}

export function rpcPathsForMetaFlag(flag: RpcProcedureTrueFlagKey): ReadonlySet<string> {
  return rpcPathsForMetaFlagIn(apiContract, flag)
}

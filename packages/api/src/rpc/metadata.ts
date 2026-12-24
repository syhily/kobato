import type { RpcProcedureMeta } from './define-procedure'

import { apiContract } from '../contract'
import {
  collectRpcMetadataFromContracts,
  rpcPathsForMetaFlagIn,
  type RpcProcedureTrueFlagKey,
} from './metadata-from-contract'

export function collectRpcMetadata<T>(
  select: (meta: RpcProcedureMeta | undefined, path: string) => T | undefined,
): T[] {
  return collectRpcMetadataFromContracts(apiContract, select)
}

export function rpcPathsForMetaFlag(flag: RpcProcedureTrueFlagKey): ReadonlySet<string> {
  return rpcPathsForMetaFlagIn(apiContract, flag)
}

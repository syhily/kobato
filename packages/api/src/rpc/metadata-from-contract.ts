import { getKobatoMeta, type RpcProcedureMeta } from '@kobato/api/rpc/define-procedure'
import { ProcedureContract } from '@orpc/contract'

function isContractTree(node: unknown): node is Record<string, unknown> {
  return typeof node === 'object' && node !== null && !(node instanceof ProcedureContract)
}

export type RpcProcedureTrueFlagKey = {
  [K in keyof RpcProcedureMeta]-?: NonNullable<RpcProcedureMeta[K]> extends true ? K : never
}[keyof RpcProcedureMeta]

export function collectRpcMetadataFromContracts<T>(
  contract: Record<string, unknown>,
  select: (meta: RpcProcedureMeta | undefined, path: string) => T | undefined,
): T[] {
  const selected: T[] = []
  function walk(tree: Record<string, unknown>, prefix: string): void {
    for (const [key, node] of Object.entries(tree)) {
      const treePath = prefix === '' ? key : `${prefix}/${key}`
      if (node instanceof ProcedureContract) {
        const value = select(getKobatoMeta(node), `/rpc/${treePath}`)
        if (value !== undefined) {
          selected.push(value)
        }
      } else if (isContractTree(node)) {
        walk(node, treePath)
      }
    }
  }
  walk(contract, '')
  return selected
}

export function rpcPathsForMetaFlagIn(
  contract: Record<string, unknown>,
  flag: RpcProcedureTrueFlagKey,
): ReadonlySet<string> {
  return new Set(collectRpcMetadataFromContracts(contract, (meta, path) => (meta?.[flag] === true ? path : undefined)))
}

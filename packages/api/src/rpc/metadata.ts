import { getKobatoMeta, type RpcProcedureMeta } from '@kobato/api/rpc/define-procedure'
import { ProcedureContract } from '@orpc/contract'

export type RpcProcedureTrueFlagKey = {
  [K in keyof RpcProcedureMeta]-?: NonNullable<RpcProcedureMeta[K]> extends true ? K : never
}[keyof RpcProcedureMeta]

function isContractTree(node: unknown): node is Record<string, unknown> {
  return typeof node === 'object' && node !== null && !(node instanceof ProcedureContract)
}

export function collectRpcMetadata<T>(
  contract: Record<string, unknown>,
  select: (meta: RpcProcedureMeta | undefined, path: string) => T | undefined,
): T[] {
  const selected: T[] = []
  const walk = (tree: Record<string, unknown>, prefix: string): void => {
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

export function rpcPathsForMetaFlag(
  flag: RpcProcedureTrueFlagKey,
  contract: Record<string, unknown>,
): ReadonlySet<string> {
  return new Set(collectRpcMetadata(contract, (meta, path) => (meta?.[flag] === true ? path : undefined)))
}

export const TELEMETRY_EXCLUDED_RPC_PATHS: ReadonlySet<string> = new Set([
  '/rpc/admin/analytics/events',
  '/rpc/public/analytics/recordDeviceEnv',
  '/rpc/public/observability/rumIntake',
  '/rpc/public/observability/rumStatus',
])

import { getKobatoMeta } from '@kobato/api/rpc/define-procedure'
import { ProcedureContract } from '@orpc/contract'

function isContractTree(node: unknown): node is Record<string, unknown> {
  return typeof node === 'object' && node !== null && !(node instanceof ProcedureContract)
}

export function collectRpcMetadataFromContracts<T>(
  contract: Record<string, unknown>,
  select: (meta: unknown, path: string) => T | undefined,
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

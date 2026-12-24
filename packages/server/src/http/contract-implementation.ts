import type { AnySchema, ErrorMap, ProcedureContract, RouterContract } from '@orpc/contract'
import type { AnyMiddleware, Procedure, RouterImplementerWithMiddlewares } from '@orpc/server'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { implement } from '@orpc/server'

export type ContractImplementation<T extends RouterContract> =
  T extends ProcedureContract<
    infer TInputSchema extends AnySchema,
    infer TOutputSchema extends AnySchema,
    infer TErrorMap extends ErrorMap
  >
    ? Procedure<any, any, TInputSchema, TOutputSchema, TErrorMap>
    : { [K in keyof T]: T[K] extends RouterContract ? ContractImplementation<T[K]> : never }

export type ContractImplementer<
  T extends RouterContract,
  TInitialContext extends object,
  TInjectedContext extends object,
> = RouterImplementerWithMiddlewares<T, TInitialContext, TInjectedContext>

interface ChainNode {
  use(middleware: AnyMiddleware): ChainNode
}

/**
 * Builds an oRPC implementer whose procedures all run `guards` first.
 *
 * oRPC's router-level `.router()` re-prepends its internal `middlewares` onto already-built procedures
 * (duplicating them when procedures were also built via `.use()`). We therefore derive every leaf from
 * a chain carrying `guards` once, and build the router tree through an unguarded builder's `router`
 * method (which only attaches the hidden contract).
 */
export function composeGuardedImplementer<
  TContract extends RouterContract,
  TInitialContext extends object,
  TInjectedContext extends object,
>(
  contract: TContract,
  guards: readonly AnyMiddleware[],
): ContractImplementer<TContract, TInitialContext, TInjectedContext> {
  const bare = unsafeCast<{ router(router: unknown): unknown }>(implement(contract))
  const chain = unsafeCast<ChainNode>(
    guards.reduce((acc: ChainNode, guard) => acc.use(guard), unsafeCast<ChainNode>(bare)),
  )
  const node: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(chain)) {
    if (typeof value !== 'function') {
      node[key] = value
    }
  }
  node.use = (middleware: AnyMiddleware) => composeGuardedImplementer(contract, [...guards, middleware])
  node.router = bare.router.bind(bare)
  return unsafeCast<ContractImplementer<TContract, TInitialContext, TInjectedContext>>(node)
}

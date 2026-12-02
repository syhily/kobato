import type { AnySchema, ErrorMap, ProcedureContract, RouterContract } from '@orpc/contract'
import type { AnyMiddleware, Context, Procedure, RouterImplementerWithMiddlewares } from '@orpc/server'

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
  TInitialContext extends Context,
  TInjectedContext extends Context,
> = RouterImplementerWithMiddlewares<T, TInitialContext, TInjectedContext>

type ChainableImplementer = {
  use(middleware: AnyMiddleware): ChainableImplementer
}

// oRPC v2's `.router()` prepends the implementer's middlewares onto every procedure, while the
// children already embed them at `.handler()` time — mounting both ways runs each shared guard
// twice. The composed implementer keeps the chained children (handlers embed the middlewares) but
// takes `.router()` from a middleware-free implementer over the same contract, which mounts
// nothing and composes the tree as built.
function composeSingleMountImplementer(chain: ChainableImplementer, bare: ChainableImplementer): ChainableImplementer {
  const composed: Record<string, unknown> = { ...unsafeCast<Record<string, unknown>>(chain) }
  const bareTree = unsafeCast<Record<string, unknown>>(bare)
  composed.router = bareTree.router
  composed.use = (middleware: AnyMiddleware) => composeSingleMountImplementer(chain.use(middleware), bare)
  return unsafeCast<ChainableImplementer>(composed)
}

export function contractImplementer<
  T extends RouterContract,
  TInitialContext extends Context,
  TInjectedContext extends Context,
>(contract: T, middlewares: readonly AnyMiddleware[]): ContractImplementer<T, TInitialContext, TInjectedContext> {
  const bare = unsafeCast<ChainableImplementer>(implement(contract))
  const chain = middlewares.reduce(
    (current: ChainableImplementer, middleware) => current.use(middleware),
    unsafeCast<ChainableImplementer>(implement(contract)),
  )
  return unsafeCast<ContractImplementer<T, TInitialContext, TInjectedContext>>(
    composeSingleMountImplementer(chain, bare),
  )
}

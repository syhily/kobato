import type { AnySchema, ErrorMap, ProcedureContract, RouterContract } from '@orpc/contract'
import type { AnyMiddleware, Context, Procedure, RouterImplementerWithMiddlewares } from '@orpc/server'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { implement, Procedure as ServerProcedure } from '@orpc/server'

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
  router(router: unknown): unknown
}

function isRouterTree(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

// oRPC v2 mounts the implementer's middlewares on every procedure built through `.handler()`
// and mounts them again in `.router()`, so composing both would execute each shared guard twice
// (v1 deduplicated the leading run automatically). Strip the duplicated leading mount so the
// shared guard runs exactly once per call.
function dedupeLeadingMiddlewares(node: unknown, leading: readonly AnyMiddleware[]): unknown {
  if (node instanceof ServerProcedure) {
    const ordered = node['~orpc'].orderedMiddlewares
    const count = leading.length
    if (count === 0 || ordered.length <= count) {
      return node
    }
    const tail = ordered.slice(count)
    const duplicated = leading.every((middleware, index) => tail[index]?.middleware === middleware)
    if (!duplicated) {
      return node
    }
    return new ServerProcedure({ ...node['~orpc'], orderedMiddlewares: tail })
  }
  if (!isRouterTree(node)) {
    return node
  }
  const deduped: Record<string, unknown> = { ...node }
  let changed = false
  for (const key of Object.keys(node)) {
    const child = dedupeLeadingMiddlewares(node[key], leading)
    if (child !== node[key]) {
      deduped[key] = child
      changed = true
    }
  }
  return changed ? deduped : node
}

function withSingleMountRouter(implementer: ChainableImplementer, leading: readonly AnyMiddleware[]) {
  const wrapped: Record<string, unknown> = { ...unsafeCast<Record<string, unknown>>(implementer) }
  const router = implementer.router.bind(implementer)
  const use = implementer.use.bind(implementer)
  wrapped.router = (tree: unknown) => dedupeLeadingMiddlewares(router(tree), leading)
  wrapped.use = (middleware: AnyMiddleware) => withSingleMountRouter(use(middleware), [...leading, middleware])
  return wrapped
}

export function contractImplementer<
  T extends RouterContract,
  TInitialContext extends Context,
  TInjectedContext extends Context,
>(contract: T, middlewares: readonly AnyMiddleware[]): ContractImplementer<T, TInitialContext, TInjectedContext> {
  const root = implement(contract).$context<TInitialContext>()
  const chained = middlewares.reduce(
    (current: ChainableImplementer, middleware) => current.use(middleware),
    unsafeCast<ChainableImplementer>(root),
  )
  return unsafeCast<ContractImplementer<T, TInitialContext, TInjectedContext>>(
    withSingleMountRouter(chained, middlewares),
  )
}

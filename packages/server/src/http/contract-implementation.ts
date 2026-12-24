import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { ProcedureContract, type AnySchema, type ErrorMap, type RouterContract } from '@orpc/contract'
import { implement, type AnyMiddleware, type Procedure, type RouterImplementerWithMiddlewares } from '@orpc/server'

export type ContractImplementer<
  T extends RouterContract,
  TInitialContext extends object,
  TInjectedContext extends object,
> = RouterImplementerWithMiddlewares<T, TInitialContext, TInjectedContext>

export type ContractImplementation<T extends RouterContract> =
  T extends ProcedureContract<
    infer TInputSchema extends AnySchema,
    infer TOutputSchema extends AnySchema,
    infer TErrorMap extends ErrorMap
  >
    ? Procedure<any, any, TInputSchema, TOutputSchema, TErrorMap>
    : { [K in keyof T]: ContractImplementation<T[K] extends RouterContract ? T[K] : never> }

interface RouterChain {
  use(middleware: AnyMiddleware): RouterChain
  router(router: unknown): unknown
}

/**
 * Attaches `guards` and `.use()` middlewares through a native router-level chain so they run
 * before input validation (`inputSchemasLengthAtUse` unset). `bareChain` stays middleware-free
 * forever: `.router()` delegates to it so oRPC only attaches the hidden contract and never
 * re-prepends middlewares onto leaves that already carry them.
 */
function buildImplementer(
  contract: RouterContract,
  guardedChain: RouterChain,
  bareChain: RouterChain,
): Record<string, unknown> {
  const node: Record<string, unknown> = {}
  const guardedRecord = unsafeCast<Record<string, unknown>>(guardedChain)
  const bareRecord = unsafeCast<Record<string, unknown>>(bareChain)

  if (!(contract instanceof ProcedureContract)) {
    for (const [key, child] of Object.entries(contract)) {
      if (child instanceof ProcedureContract) {
        node[key] = guardedRecord[key]
      } else if (typeof child === 'object' && child !== null) {
        node[key] = buildImplementer(
          child as RouterContract,
          unsafeCast<RouterChain>(guardedRecord[key]),
          unsafeCast<RouterChain>(bareRecord[key]),
        )
      }
    }
  }

  Object.defineProperties(node, {
    use: {
      value: (middleware: AnyMiddleware) => buildImplementer(contract, guardedChain.use(middleware), bareChain),
      enumerable: false,
    },
    router: { value: (router: unknown) => bareChain.router(router), enumerable: false },
  })
  return node
}

export function composeGuardedImplementer<
  TContract extends RouterContract,
  TInitialContext extends object,
  TInjectedContext extends object,
>(
  contract: TContract,
  guards: readonly AnyMiddleware[],
): RouterImplementerWithMiddlewares<TContract, TInitialContext, TInjectedContext> {
  const bareChain = unsafeCast<RouterChain>(implement(contract))
  let guardedChain = bareChain
  for (const guard of guards) {
    guardedChain = guardedChain.use(guard)
  }
  return unsafeCast<RouterImplementerWithMiddlewares<TContract, TInitialContext, TInjectedContext>>(
    buildImplementer(contract, guardedChain, bareChain),
  )
}

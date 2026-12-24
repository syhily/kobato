import { isRecord } from '@kobato/api/floor/utils/type-guards'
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
  readonly [key: string]: unknown
}

function isRouterChain(value: unknown): value is RouterChain {
  return isRecord(value) && 'use' in value && 'router' in value
}

function childChain(chain: RouterChain, key: string): RouterChain {
  const child: unknown = Reflect.get(chain, key)
  if (!isRouterChain(child)) {
    throw new Error(`oRPC implementer chain missing route segment '${key}'`)
  }
  return child
}

function buildImplementer(
  contract: RouterContract,
  guardedChain: RouterChain,
  bareChain: RouterChain,
): Record<string, unknown> {
  const node: Record<string, unknown> = {}

  if (!(contract instanceof ProcedureContract)) {
    for (const [key, child] of Object.entries(contract)) {
      if (child instanceof ProcedureContract) {
        const leaf: unknown = Reflect.get(guardedChain, key)
        if (typeof leaf !== 'object' || leaf === null) {
          throw new Error(`oRPC implementer missing procedure segment '${key}'`)
        }
        node[key] = leaf
      } else if (isRecord(child)) {
        node[key] = buildImplementer(child, childChain(guardedChain, key), childChain(bareChain, key))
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
  const bareChain: unknown = implement(contract)
  if (!isRouterChain(bareChain)) {
    throw new Error('contract root is not an oRPC router implementer')
  }
  let guardedChain = bareChain
  for (const guard of guards) {
    guardedChain = guardedChain.use(guard)
  }
  const node = buildImplementer(contract, guardedChain, bareChain)
  return unsafeCast<RouterImplementerWithMiddlewares<TContract, TInitialContext, TInjectedContext>>(node)
}

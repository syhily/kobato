import type { RpcProcedureAccess } from '@kobato/api/rpc/define-procedure'
import type { HandlerContext } from '@kobato/server/http/request-context'

import { narrowWith } from '@kobato/api/floor/utils/type-guards'
import { getProcedureAuditEvaluator } from '@kobato/api/rpc/audit-meta'
import { getKobatoMeta } from '@kobato/api/rpc/define-procedure'
import { auditEventMiddleware } from '@kobato/server/http/audit-middleware'
import {
  ProcedureContract,
  type AnyProcedureContract,
  type AnySchema,
  type ErrorMap,
  type RouterContract,
} from '@orpc/contract'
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
    ? Procedure<HandlerContext, HandlerContext, TInputSchema, TOutputSchema, TErrorMap>
    : { [K in keyof T]: ContractImplementation<T[K] extends RouterContract ? T[K] : never> }

interface RouterChain {
  use(middleware: AnyMiddleware): RouterChain
  router(router: unknown): unknown
  readonly [key: string]: unknown
}

function isRouterChain(value: unknown): value is RouterChain {
  return isRecordLike(value) && 'use' in value && 'router' in value
}

function isRecordLike(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function childChain(chain: RouterChain, key: string): RouterChain {
  const child: unknown = Reflect.get(chain, key)
  if (!isRouterChain(child)) {
    throw new Error(`oRPC implementer chain missing route segment '${key}'`)
  }
  return child
}

type GuardChainsByAccess = Record<RpcProcedureAccess, RouterChain>

function mapAccessChains(chains: GuardChainsByAccess, fn: (chain: RouterChain) => RouterChain): GuardChainsByAccess {
  return {
    public: fn(chains.public),
    authenticated: fn(chains.authenticated),
    author: fn(chains.author),
    admin: fn(chains.admin),
  }
}

function metaAccess(contract: unknown): RpcProcedureAccess | undefined {
  if (contract instanceof ProcedureContract) {
    return getKobatoMeta(contract)?.access
  }
  return undefined
}

function chainForProcedure(
  contract: AnyProcedureContract,
  defaultAccess: RpcProcedureAccess,
  chains: GuardChainsByAccess,
): RouterChain {
  const access = metaAccess(contract) ?? defaultAccess
  return chains[access]
}

function buildImplementer(
  contract: RouterContract,
  defaultAccess: RpcProcedureAccess,
  chains: GuardChainsByAccess,
  bareChain: RouterChain,
): Record<string, unknown> {
  const node: Record<string, unknown> = {}

  if (!(contract instanceof ProcedureContract)) {
    for (const [key, child] of Object.entries(contract)) {
      const childDefaultAccess = metaAccess(child) ?? defaultAccess
      if (child instanceof ProcedureContract) {
        const baseChain = chainForProcedure(child, defaultAccess, chains)
        const chain = getProcedureAuditEvaluator(child) !== undefined ? baseChain.use(auditEventMiddleware) : baseChain
        const leaf: unknown = Reflect.get(chain, key)
        if (!isRecordLike(leaf)) {
          throw new Error(`oRPC implementer missing procedure segment '${key}'`)
        }
        node[key] = leaf
      } else if (isRecordLike(child)) {
        node[key] = buildImplementer(
          child,
          childDefaultAccess,
          mapAccessChains(chains, (c) => childChain(c, key)),
          bareChain,
        )
      }
    }
  }

  Object.defineProperties(node, {
    use: {
      value: (middleware: AnyMiddleware) => {
        return buildImplementer(
          contract,
          defaultAccess,
          mapAccessChains(chains, (c) => c.use(middleware)),
          bareChain,
        )
      },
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
  guardsByAccess: Record<RpcProcedureAccess, readonly AnyMiddleware[]>,
  defaultAccess: RpcProcedureAccess,
): RouterImplementerWithMiddlewares<TContract, TInitialContext, TInjectedContext> {
  const bareChain: unknown = implement(contract)
  if (!isRouterChain(bareChain)) {
    throw new Error('contract root is not an oRPC router implementer')
  }
  const buildChain = (guards: readonly AnyMiddleware[]): RouterChain => {
    let chain = bareChain
    for (const guard of guards) {
      chain = chain.use(guard)
    }
    return chain
  }
  const chains: GuardChainsByAccess = {
    public: buildChain(guardsByAccess.public),
    authenticated: buildChain(guardsByAccess.authenticated),
    author: buildChain(guardsByAccess.author),
    admin: buildChain(guardsByAccess.admin),
  }
  const node = buildImplementer(contract, defaultAccess, chains, bareChain)
  if (
    !narrowWith<RouterImplementerWithMiddlewares<TContract, TInitialContext, TInjectedContext>>(node, isRouterChain)
  ) {
    throw new Error('failed to compose oRPC router implementer')
  }
  return node
}

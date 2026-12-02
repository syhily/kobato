import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type {
  AnySchema,
  ContractBuilder,
  ContractBuilderWithInput,
  ContractBuilderWithInputOutput,
  ContractBuilderWithOutput,
  ErrorMap,
  InitialInputSchema,
  InitialOutputSchema,
  Meta,
  ProcedureContract,
  ProcedureContractDefinition,
  RouterContract,
} from '@orpc/contract'

import { KOBATO_PROCEDURE_ERRORS, type KobatoProcedureErrors } from '@kobato/api/rpc/error-map'
import { defineMeta, oc } from '@orpc/contract'

export type HTTPMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS'

export type HTTPPath = `/${string}`

export interface ProcedureRoute<M extends HTTPMethod = HTTPMethod, P extends HTTPPath = HTTPPath> {
  method: M
  path: P
}

export type ProcedureRouteOf<T> = T extends {
  '~orpc': { meta: { route: infer R extends ProcedureRoute } }
}
  ? R
  : unknown

export interface RouteBrand<M extends HTTPMethod, P extends HTTPPath> {
  readonly '~orpc': { meta: { route: ProcedureRoute<M, P> } }
}

declare const defineProcedureRequired: unique symbol

export interface UnbrandedContractRoute {
  readonly [defineProcedureRequired]: 'declare this procedure with defineProcedure from @kobato/api/rpc/define-procedure'
}

type RouteBrandOf<T> =
  ProcedureRouteOf<T> extends ProcedureRoute<infer M extends HTTPMethod, infer P extends HTTPPath>
    ? RouteBrand<M, P>
    : UnbrandedContractRoute

export type ContractRouteDeclarations<T extends RouterContract> =
  T extends ProcedureContract<
    infer TInputSchema extends AnySchema,
    infer TOutputSchema extends AnySchema,
    infer TErrorMap extends ErrorMap
  >
    ? ProcedureContract<TInputSchema, TOutputSchema, TErrorMap> & RouteBrandOf<T>
    : { [K in keyof T]: T[K] extends RouterContract ? ContractRouteDeclarations<T[K]> : never }

export interface RpcProcedureMeta {
  readonly publicRead?: true
  readonly csrfExempt?: true
  readonly requestTimeoutMs?: number
  readonly requestBodyLimit?: {
    readonly maxBytes: number
    readonly messageKey: UiMessageId
    readonly formatMaxBytes?: boolean
  }
  readonly installGateExempt?: true
  readonly telemetryExcluded?: true
}

export const [routeMeta, getProcedureRoute] = defineMeta('route', (incoming: ProcedureRoute) => incoming)

export const [kobatoMeta, getKobatoMeta] = defineMeta('kobato', (incoming: RpcProcedureMeta) => incoming)

type NoErrors = KobatoProcedureErrors

export type NoMeta = RpcProcedureMeta

interface KobatoProcedureMeta<M extends HTTPMethod, P extends HTTPPath, TMeta> extends Meta {
  route: ProcedureRoute<M, P>
  kobato: TMeta
}

type DefinitionDef<
  TInputSchema extends AnySchema,
  TOutputSchema extends AnySchema,
  M extends HTTPMethod,
  P extends HTTPPath,
  TMeta,
> = ProcedureContractDefinition<TInputSchema, TOutputSchema, NoErrors> & {
  meta: KobatoProcedureMeta<M, P, TMeta>
}

export interface ProcedureDefinition<
  M extends HTTPMethod,
  P extends HTTPPath,
  TMeta extends RpcProcedureMeta = NoMeta,
> extends ContractBuilder<NoErrors> {
  '~orpc': DefinitionDef<InitialInputSchema, InitialOutputSchema, M, P, TMeta>
  input<U extends AnySchema>(schema: U): ProcedureDefinitionWithInput<M, P, TMeta, U>
  output<U extends AnySchema>(schema: U): ProcedureDefinitionWithOutput<M, P, TMeta, U>
}

export interface ProcedureDefinitionWithInput<
  M extends HTTPMethod,
  P extends HTTPPath,
  TMeta extends RpcProcedureMeta,
  TInputSchema extends AnySchema,
> extends ContractBuilderWithInput<TInputSchema, NoErrors> {
  '~orpc': DefinitionDef<TInputSchema, InitialOutputSchema, M, P, TMeta>
  output<U extends AnySchema>(schema: U): ProcedureDefinitionWithInputOutput<M, P, TMeta, TInputSchema, U>
}

export interface ProcedureDefinitionWithOutput<
  M extends HTTPMethod,
  P extends HTTPPath,
  TMeta extends RpcProcedureMeta,
  TOutputSchema extends AnySchema,
> extends ContractBuilderWithOutput<TOutputSchema, NoErrors> {
  '~orpc': DefinitionDef<InitialInputSchema, TOutputSchema, M, P, TMeta>
  input<U extends AnySchema>(schema: U): ProcedureDefinitionWithInputOutput<M, P, TMeta, U, TOutputSchema>
}

export interface ProcedureDefinitionWithInputOutput<
  M extends HTTPMethod,
  P extends HTTPPath,
  TMeta extends RpcProcedureMeta,
  TInputSchema extends AnySchema,
  TOutputSchema extends AnySchema,
> extends ContractBuilderWithInputOutput<TInputSchema, TOutputSchema, NoErrors> {
  '~orpc': DefinitionDef<TInputSchema, TOutputSchema, M, P, TMeta>
}

export function defineProcedure<const M extends HTTPMethod, const P extends HTTPPath>(route: {
  method: M
  path: P
}): ProcedureDefinition<M, P>
export function defineProcedure<
  const M extends HTTPMethod,
  const P extends HTTPPath,
  const TMeta extends RpcProcedureMeta,
>(route: { method: M; path: P }, options: TMeta): ProcedureDefinition<M, P, TMeta>
export function defineProcedure<const M extends HTTPMethod, const P extends HTTPPath>(
  route: { method: M; path: P },
  options?: RpcProcedureMeta,
): ProcedureDefinition<M, P> {
  if (
    options?.requestTimeoutMs !== undefined &&
    (!Number.isInteger(options.requestTimeoutMs) || options.requestTimeoutMs <= 0)
  ) {
    throw new RangeError('requestTimeoutMs must be a positive integer')
  }
  if (
    options?.requestBodyLimit !== undefined &&
    (!Number.isInteger(options.requestBodyLimit.maxBytes) || options.requestBodyLimit.maxBytes <= 0)
  ) {
    throw new RangeError('requestBodyLimit.maxBytes must be a positive integer')
  }
  const builder = oc.meta(routeMeta(route), kobatoMeta(options ?? {})).errors(KOBATO_PROCEDURE_ERRORS)
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return builder as ProcedureDefinition<M, P>
}

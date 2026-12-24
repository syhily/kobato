import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { Meta } from '@orpc/contract'

import { KOBATO_PROCEDURE_ERRORS } from '@kobato/api/rpc/error-map'
import { defineMeta, oc } from '@orpc/contract'

export type HttpMethod = 'GET' | 'POST'

export type RpcProcedureAccess = 'public' | 'authenticated' | 'author' | 'admin'

export interface RpcProcedureOptions {
  readonly access?: RpcProcedureAccess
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

export interface RpcProcedureMeta extends RpcProcedureOptions {
  readonly httpMethod: HttpMethod
}

const [kobatoMeta, readKobatoMeta] = defineMeta('kobato', (incoming: RpcProcedureMeta, current?: RpcProcedureMeta) => ({
  ...current,
  ...incoming,
}))

export function getKobatoMeta(procedure: { '~orpc': { meta: Meta } }): RpcProcedureMeta | undefined {
  return readKobatoMeta(procedure)
}

export function httpMethodOfProcedure(procedure: { '~orpc': { meta: Meta } }): HttpMethod {
  return getKobatoMeta(procedure)?.httpMethod ?? 'POST'
}

function buildRpcProcedure(method: HttpMethod, options: RpcProcedureOptions) {
  if (
    options.requestTimeoutMs !== undefined &&
    (!Number.isInteger(options.requestTimeoutMs) || options.requestTimeoutMs <= 0)
  ) {
    throw new RangeError('requestTimeoutMs must be a positive integer')
  }
  if (
    options.requestBodyLimit !== undefined &&
    (!Number.isInteger(options.requestBodyLimit.maxBytes) || options.requestBodyLimit.maxBytes <= 0)
  ) {
    throw new RangeError('requestBodyLimit.maxBytes must be a positive integer')
  }
  return oc.meta(kobatoMeta({ ...options, httpMethod: method })).errors(KOBATO_PROCEDURE_ERRORS)
}

export function defineQuery(options: RpcProcedureOptions = {}) {
  return buildRpcProcedure('GET', options)
}

export function defineMutation(options: RpcProcedureOptions = {}) {
  return buildRpcProcedure('POST', options)
}

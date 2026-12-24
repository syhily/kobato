import { COMMON_ERROR_STATUSES, createORPCErrorFromJson, isORPCErrorJson, ORPCError, RPCSerializer } from '@orpc/client'

import { isRecord } from '../floor/utils/type-guards'

const COMMON_ERROR_STATUS_BY_CODE: Readonly<Record<string, number>> = COMMON_ERROR_STATUSES

export function commonErrorStatus(code: string): number | undefined {
  return COMMON_ERROR_STATUS_BY_CODE[code]
}

export function errorHttpStatus(error: unknown): number | undefined {
  if (error instanceof ORPCError) {
    return commonErrorStatus(String(error.code))
  }
  return undefined
}

function serializer(): RPCSerializer {
  return new RPCSerializer()
}

export function serializeKobatoRpcInput(input: unknown): Record<string, unknown> {
  const serialized: unknown = serializer().serialize(input)
  if (!isRecord(serialized)) {
    throw new Error('RPC input must serialize to a plain record')
  }
  return serialized
}

export function serializeKobatoRpcQueryInput(input: unknown): string {
  return JSON.stringify(serializeKobatoRpcInput(input))
}

function isRpcErrorStatus(status: number): boolean {
  return status < 200 || status >= 400
}

function perimeterError(decoded: unknown): ORPCError<string, unknown> | null {
  if (!isRecord(decoded) || !isRecord(decoded.error)) {
    return null
  }
  const error = decoded.error
  if (typeof error.code !== 'string' || typeof error.message !== 'string') {
    return null
  }
  const descriptor = error.descriptor
  const issues = error.issues
  return createORPCErrorFromJson({
    defined: false,
    code: error.code,
    message: error.message,
    data: {
      ...(isRecord(descriptor) ? { descriptor } : {}),
      ...(Array.isArray(issues) ? { issues } : {}),
    },
  })
}

export function decodeKobatoRpcResponse(payload: unknown, status: number): unknown {
  if (isRpcErrorStatus(status)) {
    const perimeter = perimeterError(payload)
    if (perimeter !== null) {
      throw perimeter
    }
  }
  const decoded = serializer().deserialize(payload)
  if (!isRpcErrorStatus(status)) {
    return decoded
  }
  if (isORPCErrorJson(decoded)) {
    throw createORPCErrorFromJson(decoded)
  }
  throw new ORPCError('MALFORMED_ORPC_ERROR_RESPONSE', { data: decoded })
}

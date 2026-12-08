import type { TusHttpResponseLike } from '@kobato/sdk/browser/resumable-upload-model'

import { commonErrorStatus, decodeKobatoRpcResponse } from '@kobato/api/client/rpc-serialization'
import { isRecord } from '@kobato/api/floor/utils/type-guards'

function isTusResponse(value: unknown): value is TusHttpResponseLike {
  return isRecord(value) && typeof value.getStatus === 'function'
}

function originalResponseOf(error: unknown): TusHttpResponseLike | null {
  if (!isRecord(error) || !isTusResponse(error.originalResponse)) {
    return null
  }
  return error.originalResponse
}

function isOrpcError(error: unknown): error is { code: string } {
  return error instanceof Error && error.name === 'ORPCError' && 'code' in error && typeof error.code === 'string'
}

function isOrpcErrorJsonLike(value: unknown): boolean {
  if (!isRecord(value)) {
    return false
  }
  for (const key of Object.keys(value)) {
    if (key !== 'defined' && key !== 'code' && key !== 'message' && key !== 'data') {
      return false
    }
  }
  return typeof value.defined === 'boolean' && typeof value.code === 'string' && typeof value.message === 'string'
}

function isDecodableRpcErrorPayload(payload: unknown): boolean {
  if (!isRecord(payload)) {
    return false
  }
  if (isRecord(payload.json)) {
    return isOrpcErrorJsonLike(payload.json)
  }
  return isRecord(payload.error) && typeof payload.error.code === 'string' && typeof payload.error.message === 'string'
}

function decodeRpcErrorMessage(body: string, status: number): string | null {
  let payload: unknown
  try {
    payload = JSON.parse(body)
  } catch {
    return null
  }
  if (!isDecodableRpcErrorPayload(payload)) {
    return null
  }
  try {
    decodeKobatoRpcResponse(payload, status)
  } catch (decoded) {
    return decoded instanceof Error && decoded.message !== '' ? decoded.message : null
  }
  return null
}

export function statusOfError(error: unknown): number | null {
  const response = originalResponseOf(error)
  if (response !== null) {
    return response.getStatus()
  }
  if (isOrpcError(error)) {
    return commonErrorStatus(error.code) ?? null
  }
  return null
}

export function messageOfError(error: unknown, fallback: string): string {
  const response = originalResponseOf(error)
  if (response !== null) {
    const body = response.getBody()
    if (typeof body === 'string' && body !== '') {
      const decoded = decodeRpcErrorMessage(body, response.getStatus())
      if (decoded !== null) {
        return decoded
      }
    }
    return fallback
  }
  return error instanceof Error && error.message !== '' ? error.message : fallback
}

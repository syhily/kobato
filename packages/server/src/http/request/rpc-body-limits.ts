import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { apiContract } from '@kobato/api/contract'
import { collectRpcMetadata } from '@kobato/api/rpc/metadata'

export interface RpcBodyLimit {
  path: string
  maxBytes: number
  messageKey: UiMessageId
  formatMaxBytes?: boolean
}

export const RPC_BODY_LIMITS: readonly RpcBodyLimit[] = collectRpcMetadata(apiContract, (meta, path) => {
  const limit = meta?.requestBodyLimit
  if (limit === undefined) {
    return undefined
  }
  return {
    path,
    maxBytes: limit.maxBytes,
    messageKey: limit.messageKey,
    ...(limit.formatMaxBytes === true ? { formatMaxBytes: true } : {}),
  }
})

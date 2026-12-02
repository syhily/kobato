import type { HandlerContext } from '@kobato/server/http/orpc-base'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { apiRouter } from '@kobato/server/http/api-router'
import { KOBATO_RPC_ERROR_STATUSES } from '@kobato/server/http/orpc-base'
import { assertRecord } from '@kobato/server/tests/utils/assert'
import { RPCHandler } from '@orpc/server/fetch'

const handler = new RPCHandler(apiRouter, { errorStatuses: KOBATO_RPC_ERROR_STATUSES })

export async function callRpc(path: string, input: unknown, context: HandlerContext): Promise<Response> {
  const req = new Request(`http://localhost/rpc${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ json: input }),
  })
  const result = await handler.handle(req, { prefix: '/rpc', context })
  if (!result.matched) {
    throw new Error(`No route matched for ${path}`)
  }
  return result.response
}

export async function parseRpcJson<T>(response: Response): Promise<T> {
  const body = assertRecord(await response.json())
  return unsafeCast<T>(body.json)
}

import type { HandlerContext } from '@kobato/server/http/request-context'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { apiRouter } from '@kobato/server/http/api-router'
import { assertRecord } from '@kobato/server/tests/utils/assert'
import { RPCHandler } from '@orpc/server/fetch'

const handler = new RPCHandler(apiRouter)

export async function callRpc(
  path: string,
  input: unknown,
  context: HandlerContext,
  headers?: Record<string, string>,
): Promise<Response> {
  const req = new Request(`http://localhost/rpc${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ json: input }),
  })
  context.request = req
  const result = await handler.handle(req, { prefix: '/rpc', context })
  if (!result.matched) {
    throw new Error(`No route matched for ${path}`)
  }
  const merged = new Headers(result.response.headers)
  context.responseHeaders.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') {
      merged.append(key, value)
    } else {
      merged.set(key, value)
    }
  })
  return new Response(result.response.body, { status: result.response.status, headers: merged })
}

export async function parseRpcJson<T>(response: Response): Promise<T> {
  const body = assertRecord(await response.json())
  return unsafeCast<T>(body.json)
}

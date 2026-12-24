import type { HandlerContext } from '@kobato/server/http/request-context'

import { apiRouter } from '@kobato/server/http/api-router'
import { RPCSerializer } from '@orpc/client'
import { RPCHandler } from '@orpc/server/fetch'
import z from 'zod'

const handler = new RPCHandler(apiRouter)
const rpcEnvelopeSchema = z.looseObject({ json: z.json() })
const serializer = new RPCSerializer()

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

export async function parseRpcJson<S extends z.ZodType>(response: Response, schema: S): Promise<z.output<S>> {
  const envelope = rpcEnvelopeSchema.parse(await response.json())
  const r = schema.safeParse(envelope.json)
  if (!r.success) {
    console.error('PARSE_FAIL_STATUS', response.status, JSON.stringify(envelope.json).slice(0, 400))
  }
  return schema.parse(serializer.deserialize(envelope))
}

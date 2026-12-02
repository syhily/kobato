import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { defineProcedure } from '@kobato/api/rpc/define-procedure'
import {
  DEFAULT_RPC_TIMEOUT_MS,
  implementPublic,
  kobatoRpcTimeoutMs,
  kobatoTimeoutInterceptor,
} from '@kobato/server/http/orpc-base'
import { makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { RPCHandler } from '@orpc/server/fetch'
import { TimeoutHandlerPlugin } from '@orpc/server/plugins'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

const contract = {
  slow: defineProcedure({ method: 'POST', path: '/timeout-test/slow' }, { requestTimeoutMs: 20 })
    .input(z.object({}))
    .output(z.object({ ok: z.boolean() })),
  patient: defineProcedure({ method: 'POST', path: '/timeout-test/patient' }, { requestTimeoutMs: 1_800_000 })
    .input(z.object({}))
    .output(z.object({ ok: z.boolean() })),
  default_: defineProcedure({ method: 'POST', path: '/timeout-test/default' })
    .input(z.object({}))
    .output(z.object({ ok: z.boolean() })),
}

const impl = implementPublic(contract)
const handler = new RPCHandler(
  impl.router({
    slow: impl.slow.handler(({ signal }) => {
      return new Promise<never>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
    }),
    patient: impl.patient.handler(() => ({ ok: true })),
    default_: impl.default_.handler(() => ({ ok: true })),
  }),
  {
    interceptors: [kobatoTimeoutInterceptor],
    plugins: [new TimeoutHandlerPlugin({ timeout: ({ procedure }) => kobatoRpcTimeoutMs(procedure) })],
  },
)

async function call(path: string): Promise<Response> {
  const result = await handler.handle(
    new Request(`http://localhost/rpc/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ json: {} }),
    }),
    { prefix: '/rpc', context: makePublicCtx() },
  )
  if (!result.matched) {
    throw new Error(`no route matched for ${path}`)
  }
  return result.response
}

describe('kobatoRpcTimeoutMs', () => {
  it('reads the declared requestTimeoutMs and falls back to the default', () => {
    expect(kobatoRpcTimeoutMs(contract.slow)).toBe(20)
    expect(kobatoRpcTimeoutMs(contract.patient)).toBe(1_800_000)
    expect(kobatoRpcTimeoutMs(contract.default_)).toBe(DEFAULT_RPC_TIMEOUT_MS)
  })
})

describe('the oRPC deadline', () => {
  it('answers 503 error.api.timeout when a procedure unwinds past its declared budget', async () => {
    const res = await call('slow')
    expect(res.status).toBe(503)
    const body = unsafeCast<{ json: Record<string, unknown> }>(await res.json())
    expect(body).toMatchObject({
      json: {
        defined: true,
        code: 'SERVICE_UNAVAILABLE',
        data: { descriptor: { messageKey: 'error.api.timeout' } },
      },
    })
  })

  it('does not cut a procedure that answers inside its budget', async () => {
    const res = await call('default_')
    expect(res.status).toBe(200)
  })
})

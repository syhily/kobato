import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { likesContract } from '@kobato/api/rpc/public/likes'
import { RPCHandler } from '@orpc/server/fetch'
import { describe, expect, it } from 'vitest'

import type { HandlerContext } from '../../../../../../src/http/request-context'

import { likesRouter } from '../../../../../../src/http/controllers/public/likes.controller'
import { orpcInputValidationInterceptor } from '../../../../../../src/http/orpc-base'
import { makePublicCtx } from '../../../../../utils/mock-ctx'

interface ImplementedDef {
  meta: { route?: { method?: string; path?: string } }
  inputSchemas: readonly unknown[]
  outputSchemas: readonly unknown[]
  orderedMiddlewares: readonly unknown[]
}

const LIKE_KEYS = ['increase', 'decrease', 'validate'] as const

function def(procedure: unknown): ImplementedDef {
  return unsafeCast<{ '~orpc': ImplementedDef }>(procedure)['~orpc']
}

describe('likesRouter ⇄ likesContract parity', () => {
  it('implements exactly the contract keys', () => {
    expect(Object.keys(likesRouter).sort()).toEqual(Object.keys(likesContract).sort())
  })

  it.each(LIKE_KEYS)('%s keeps the contract route method and path', (key) => {
    expect(def(likesRouter[key]).meta.route).toEqual(likesContract[key]['~orpc'].meta.route)
  })

  it.each(LIKE_KEYS)('%s validates through the contract schemas by reference', (key) => {
    expect(def(likesRouter[key]).inputSchemas[0]).toBe(likesContract[key]['~orpc'].inputSchemas![0])
    expect(def(likesRouter[key]).outputSchemas[0]).toBe(likesContract[key]['~orpc'].outputSchemas![0])
  })

  it('mounts the public base middleware exactly once per procedure', () => {
    for (const procedure of Object.values(likesRouter)) {
      expect(def(procedure).orderedMiddlewares).toHaveLength(1)
    }
  })
})

const handler = new RPCHandler<HandlerContext>(
  { likes: likesRouter },
  {
    clientInterceptors: [orpcInputValidationInterceptor],
  },
)

async function rpc(path: string, input: unknown) {
  const result = await handler.handle(
    new Request(`http://localhost/rpc${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ json: input }),
    }),
    { prefix: '/rpc', context: makePublicCtx() },
  )
  if (!result.matched) {
    throw new Error(`No route matched for ${path}`)
  }
  return result.response
}

describe('likesRouter wire validation', () => {
  it('rejects an increase without a key before any handler work', async () => {
    const res = await rpc('/likes/increase', {})
    expect(res.status).toBe(400)
    const body = unsafeCast<{ json: { code: string; message: string } }>(await res.json())
    expect(body.json.code).toBe('BAD_REQUEST')
    expect(body.json.message).toContain('key')
  })

  it('rejects a decrease missing its token', async () => {
    const res = await rpc('/likes/decrease', { key: 'post:1' })
    expect(res.status).toBe(400)
  })

  it('rejects a validate with a non-string key', async () => {
    const res = await rpc('/likes/validate', { key: 1, token: 'tok' })
    expect(res.status).toBe(400)
  })

  it('does not match unknown procedure paths', async () => {
    const result = await handler.handle(
      new Request('http://localhost/rpc/likes/unknown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ json: {} }),
      }),
      { prefix: '/rpc', context: makePublicCtx() },
    )
    expect(result.matched).toBe(false)
  })
})

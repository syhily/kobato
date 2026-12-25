import type { LikeIncreaseInput } from '@kobato/api/contracts/public/likes'
import type { ContractImplementation } from '@kobato/server/http/contract-implementation'
import type { AuthedHandlerContext, HandlerContext } from '@kobato/server/http/request-context'
import type { MergedContext } from '@orpc/server'

import { apiContract } from '@kobato/api/contract'
import { adminPostsContract } from '@kobato/api/rpc/admin/posts'
import { getKobatoMeta, defineQuery } from '@kobato/api/rpc/define-procedure'
import { likesContract } from '@kobato/api/rpc/public/likes'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { apiRouter } from '@kobato/server/http/api-router'
import { likesRouter } from '@kobato/server/http/controllers/public/likes.controller'
import { implementForAccess, resourceRateLimit } from '@kobato/server/http/orpc-base'
import { DomainError } from '@kobato/server/infra/http/errors'
import { makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { ORPCError, os } from '@orpc/server'
import { RPCHandler } from '@orpc/server/fetch'
import { describe, expect, expectTypeOf, it } from 'vitest'
import z from 'zod'

type LikesShape = ContractImplementation<typeof likesContract>

const driftedValidateInput = z.object({ key: z.number() })
const driftedValidateOutput = z.object({ key: z.string().trim(), valid: z.boolean() })
const okOutput = z.object({ ok: z.boolean() })
const authedDecreaseInput = z.object({ key: z.string().trim(), token: z.string().trim() })
const authedDecreaseOutput = z.object({ key: z.string().trim(), likes: z.number() })

describe('contract implementer typing', () => {
  it('derives handler input, output, and context types from the contract', () => {
    const impl = implementForAccess(likesContract, 'public')
    impl.increase.handler(({ input, context }) => {
      expectTypeOf(input).toEqualTypeOf<LikeIncreaseInput>()
      expectTypeOf(context).toEqualTypeOf<MergedContext<HandlerContext, HandlerContext>>()
      return { key: input.key, likes: 0 }
    })
    const authedLikesContract = {
      decrease: defineQuery({ access: 'authenticated' }).input(authedDecreaseInput).output(authedDecreaseOutput),
    }
    implementForAccess(authedLikesContract, 'authenticated').decrease.handler(({ input, context }) => {
      expectTypeOf(input).toEqualTypeOf<{ key: string; token: string }>()
      expectTypeOf(context).toEqualTypeOf<MergedContext<HandlerContext, AuthedHandlerContext>>()
      return { key: input.key, likes: 0 }
    })
    expect(true).toBe(true)
  })

  it('rejects handler outputs that miss the contract output shape', () => {
    const impl = implementForAccess(likesContract, 'public')
    // @ts-expect-error — the output must satisfy likeIncreaseOutput (likes is missing)
    impl.increase.handler(({ input }) => ({ key: input.key }))
    // @ts-expect-error — public handlers also answer with the contract output (likes must be a number)
    implementForAccess(likesContract, 'public').decrease.handler(({ input }) => ({ key: input.key, likes: 'none' }))
    expect(true).toBe(true)
  })

  it('keeps contract meta and schemas through procedure-level and router-level use()', () => {
    const impl = implementForAccess(likesContract, 'public')
    const procedureLevel = impl.increase.use(resourceRateLimit).handler(({ input }) => ({ key: input.key, likes: 0 }))
    const routerLevel = implementForAccess(likesContract, 'public')
      .use(resourceRateLimit)
      .decrease.handler(({ input }) => ({ key: input.key, likes: 0 }))
    expect(getKobatoMeta(procedureLevel)).toEqual(getKobatoMeta(likesContract.increase))
    expect(getKobatoMeta(routerLevel)).toEqual(getKobatoMeta(likesContract.decrease))
    expect(procedureLevel['~orpc'].inputSchemas![0]).toBe(likesContract.increase['~orpc'].inputSchemas![0])
    expect(routerLevel['~orpc'].inputSchemas![0]).toBe(likesContract.decrease['~orpc'].inputSchemas![0])
  })
})

describe('router composition against the contract', () => {
  it('likesRouter and its apiRouter mount match the contract shape and schemas', () => {
    const composed: LikesShape = likesRouter
    const mounted: LikesShape = apiRouter.public.likes
    expectTypeOf(apiRouter).toExtend<ContractImplementation<typeof apiContract>>()
    for (const key of ['increase', 'decrease', 'validate'] as const) {
      expect(getKobatoMeta(composed[key])).toEqual(getKobatoMeta(likesContract[key]))
      expect(mounted[key]['~orpc'].inputSchemas).toEqual(likesContract[key]['~orpc'].inputSchemas)
      expect(mounted[key]['~orpc'].outputSchemas).toEqual(likesContract[key]['~orpc'].outputSchemas)
    }
  })

  it('rejects implementations that drift from the contract', () => {
    const wrongSchema = implementForAccess(
      {
        ...likesContract,
        validate: defineQuery().input(driftedValidateInput).output(driftedValidateOutput),
      },
      'public',
    )

    const _schemaDrift: LikesShape = {
      ...likesRouter,
      // @ts-expect-error — validate takes { key: string; token: string }
      validate: wrongSchema.validate.handler(() => ({ key: 'post:1', valid: true })),
    }
    // @ts-expect-error — validate is missing
    const _missingKey: LikesShape = { increase: likesRouter.increase, decrease: likesRouter.decrease }
    // @ts-expect-error — the contract declares no `extra` procedure
    const _extraKey: LikesShape = { ...likesRouter, extra: likesRouter.validate }
    const _atRouter = () =>
      // @ts-expect-error — impl.router enforces the same shape before composition
      implementForAccess(likesContract, 'public').router({
        increase: likesRouter.increase,
        decrease: likesRouter.decrease,
      })
    expect(true).toBe(true)
  })

  it('carries the declared publicRead meta through implementation and mounting', () => {
    const mountedMeta = getKobatoMeta(apiRouter.public.content.home)
    expect(mountedMeta).toMatchObject({ publicRead: true, httpMethod: 'GET', access: 'public' })
    expect(mountedMeta?.publicRead).toBe(true)
    expect(getKobatoMeta(apiRouter.admin.comments.getRaw)).toEqual({ httpMethod: 'GET', access: 'admin' })
  })

  it('keeps schema identity on shared revision contracts', () => {
    const postsShape: ContractImplementation<typeof adminPostsContract> = apiRouter.admin.posts
    expect(postsShape.saveDraft['~orpc'].inputSchemas![0]).toBe(adminPostsContract.saveDraft['~orpc'].inputSchemas![0])
    expect(postsShape.saveDraft['~orpc'].outputSchemas![0]).toBe(
      adminPostsContract.saveDraft['~orpc'].outputSchemas![0],
    )
    expect(postsShape.publishLatest['~orpc'].inputSchemas![0]).toBe(
      adminPostsContract.publishLatest['~orpc'].inputSchemas![0],
    )
  })
})

describe('declared procedure errors over the RPC handler', () => {
  const impl = implementForAccess(likesContract, 'public')
  const router = impl.router({
    increase: impl.increase.handler(() => {
      throw new ORPCError('TOO_MANY_REQUESTS', {
        message: 'bare throw',
        data: { descriptor: { messageKey: 'error.api.rateLimited', fallbackMessage: 'Too many requests.' } },
      })
    }),
    decrease: impl.decrease.handler(() => {
      throw new DomainError('NOT_FOUND', { messageKey: 'error.api.notFound', fallbackMessage: 'Resource not found.' })
    }),
    validate: impl.validate.handler(({ input }) => ({ key: input.key, valid: true })),
  })
  const handler = new RPCHandler(router)

  async function rpcError(
    path: string,
    input: Record<string, unknown>,
  ): Promise<{ defined: unknown; code: unknown; data: unknown }> {
    const result = await handler.handle(
      new Request(`http://localhost/rpc/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ json: input }),
      }),
      { prefix: '/rpc', context: makePublicCtx() },
    )
    if (!result.matched) {
      throw new Error(`no route matched for ${path}`)
    }
    const body = testFixture<{ json: { defined: unknown; code: unknown; data: unknown } }>(await result.response.json())
    return body.json
  }

  it('reconciles a bare ORPCError with a matching code and data into a defined error', async () => {
    const error = await rpcError('increase', { key: 'post:1' })
    expect(error.defined).toBe(true)
    expect(error.code).toBe('TOO_MANY_REQUESTS')
    expect(error.data).toMatchObject({ descriptor: { messageKey: 'error.api.rateLimited' } })
  })

  it('reconciles the domain guard translation into a defined error', async () => {
    const error = await rpcError('decrease', { key: 'post:1', token: 't' })
    expect(error.defined).toBe(true)
    expect(error.code).toBe('NOT_FOUND')
  })

  it('runs router-level .use() middleware once per request alongside built-in guards', async () => {
    const guarded = implementForAccess({ ping: defineQuery().output(okOutput) }, 'public').use(
      os.$context<HandlerContext>().middleware(async ({ next }) => next({})),
    )
    const pingProc = guarded.ping.handler(() => ({ ok: true }))
    const assembled = guarded.router({ ping: pingProc })
    expect(assembled.ping['~orpc'].orderedMiddlewares).toHaveLength(2)
  })
})

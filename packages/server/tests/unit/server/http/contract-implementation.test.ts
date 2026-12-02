import type { LikeIncreaseInput } from '@kobato/api/contracts/public/likes'
import type { ProcedureRoute, ProcedureRouteOf } from '@kobato/api/rpc/define-procedure'
import type { ContractImplementation } from '@kobato/server/http/contract-implementation'
import type { AuthedHandlerContext, HandlerContext } from '@kobato/server/http/orpc-base'
import type { MergedContext } from '@orpc/server'

import { apiContract } from '@kobato/api/contract'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { adminPagesContract } from '@kobato/api/rpc/admin/pages'
import { adminPostsContract } from '@kobato/api/rpc/admin/posts'
import { defineProcedure } from '@kobato/api/rpc/define-procedure'
import { likesContract } from '@kobato/api/rpc/public/likes'
import { apiRouter } from '@kobato/server/http/api-router'
import { adminPostsRouter } from '@kobato/server/http/controllers/admin/posts.controller'
import { likesRouter } from '@kobato/server/http/controllers/public/likes.controller'
import { implementAuthed, implementPublic, resourceRateLimit } from '@kobato/server/http/orpc-base'
import { oc } from '@orpc/contract'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { z } from 'zod'

type LikesShape = ContractImplementation<typeof likesContract>

type AllBranded<T> = T extends { '~orpc': unknown }
  ? ProcedureRouteOf<T> extends ProcedureRoute
    ? true
    : false
  : false extends { [K in keyof T]: AllBranded<T[K]> }[keyof T]
    ? false
    : true

const plainContract = { ping: oc.output(z.object({ ok: z.boolean() })) }
const plainImpl = implementPublic(plainContract)
const plainPing = plainImpl.ping.handler(() => ({ ok: true }))

const impl = implementPublic(likesContract)

describe('contract implementer typing', () => {
  it('derives handler input, output, and context types from the contract', () => {
    impl.increase.handler(({ input, context }) => {
      expectTypeOf(input).toEqualTypeOf<LikeIncreaseInput>()
      expectTypeOf(context).toEqualTypeOf<MergedContext<HandlerContext, HandlerContext>>()
      return { key: input.key, likes: 0 }
    })
    implementAuthed(likesContract).decrease.handler(({ input, context }) => {
      expectTypeOf(input).toEqualTypeOf<{ key: string; token: string }>()
      expectTypeOf(context).toEqualTypeOf<MergedContext<HandlerContext, AuthedHandlerContext>>()
      return { key: input.key, likes: 0 }
    })
    expect(true).toBe(true)
  })

  it('rejects handler outputs that miss the contract output shape', () => {
    // @ts-expect-error — the output must satisfy likeIncreaseOutput (likes is missing)
    impl.increase.handler(({ input }) => ({ key: input.key }))
    // @ts-expect-error — authed handlers still answer with the contract output (likes must be a number)
    implementAuthed(likesContract).decrease.handler(({ input }) => ({ key: input.key, likes: 'none' }))
    expect(true).toBe(true)
  })

  it('keeps the contract route through procedure-level and router-level use()', () => {
    const procedureLevel = impl.increase.use(resourceRateLimit).handler(({ input }) => ({ key: input.key, likes: 0 }))
    const routerLevel = implementPublic(likesContract)
      .use(resourceRateLimit)
      .decrease.handler(({ input }) => ({ key: input.key, likes: 0 }))
    expect(procedureLevel['~orpc'].meta.route).toEqual(likesContract.increase['~orpc'].meta.route)
    expect(routerLevel['~orpc'].meta.route).toEqual(likesContract.decrease['~orpc'].meta.route)
  })
})

describe('router composition against the contract', () => {
  it('likesRouter and its apiRouter mount match the contract shape and carry its route at runtime', () => {
    const composed: LikesShape = likesRouter
    const mounted: LikesShape = apiRouter.public.likes
    expectTypeOf(apiRouter).toExtend<ContractImplementation<typeof apiContract>>()
    expectTypeOf(likesContract.increase['~orpc'].meta.route.method).toEqualTypeOf<'POST'>()
    expectTypeOf(likesContract.increase['~orpc'].meta.route.path).toEqualTypeOf<'/likes/increase'>()
    expectTypeOf(likesContract.validate['~orpc'].meta.route.method).toEqualTypeOf<'GET'>()
    for (const key of ['increase', 'decrease', 'validate'] as const) {
      expect(composed[key]['~orpc'].meta.route).toEqual(likesContract[key]['~orpc'].meta.route)
      expect(mounted[key]['~orpc'].meta.route).toEqual(likesContract[key]['~orpc'].meta.route)
    }
  })

  it('rejects implementations that drift from the contract', () => {
    const wrongSchema = implementPublic({
      ...likesContract,
      validate: defineProcedure({ method: 'GET', path: '/likes/validate' })
        .input(z.object({ key: z.number() }))
        .output(z.object({ key: z.string(), valid: z.boolean() })),
    })

    const _schemaDrift: LikesShape = {
      ...likesRouter,
      // @ts-expect-error — validate takes { key: string; token: string }
      validate: wrongSchema.validate.handler(() => ({ key: 'post:1', valid: true })),
    }
    // @ts-expect-error — validate is missing
    const _missingKey: LikesShape = { increase: likesRouter.increase, decrease: likesRouter.decrease }
    // @ts-expect-error — the contract declares no `extra` procedure
    const _extraKey: LikesShape = { ...likesRouter, extra: likesRouter.validate }
    // @ts-expect-error — impl.router enforces the same shape before composition
    const _atRouter = () => impl.router({ increase: likesRouter.increase, decrease: likesRouter.decrease })
    expect(true).toBe(true)
  })

  it('reports no route brand for plain oc contract procedures (fail closed at the composition root)', () => {
    expectTypeOf<ProcedureRouteOf<typeof plainPing>>().toEqualTypeOf<unknown>()
    expect(plainPing['~orpc'].meta.route).toBeUndefined()
    expectTypeOf<AllBranded<typeof plainContract>>().toEqualTypeOf<false>()
    // @ts-expect-error — impl.router still enforces the contract shape before composition
    const _atRouter = () => plainImpl.router({ ping: likesRouter.increase })
  })

  it('carries the declared publicRead meta through implementation and mounting', () => {
    type HomeMeta = (typeof apiContract)['public']['content']['home']['~orpc']['meta']['kobato']
    expectTypeOf<HomeMeta['publicRead']>().toEqualTypeOf<true>()
    const mountedMeta = unsafeCast<{ kobato?: { publicRead?: unknown } }>(
      apiRouter.public.content.home['~orpc'].meta,
    ).kobato
    expect(mountedMeta).toEqual(apiContract.public.content.home['~orpc'].meta.kobato)
    expect(mountedMeta?.publicRead).toBe(true)
    expect(apiRouter.public.comments.getRaw['~orpc'].meta.kobato).toEqual({})
  })

  it('every leaf of the contract tree carries an exact route brand', () => {
    expectTypeOf<AllBranded<typeof apiContract>>().toEqualTypeOf<true>()
    expectTypeOf<AllBranded<typeof likesContract>>().toEqualTypeOf<true>()
    expectTypeOf<AllBranded<typeof adminPostsContract>>().toEqualTypeOf<true>()
    expectTypeOf<AllBranded<typeof plainPing>>().toEqualTypeOf<false>()
    expectTypeOf<
      AllBranded<{ nested: { ok: typeof likesContract.increase; plain: typeof plainPing } }>
    >().toEqualTypeOf<false>()
  })
})

describe('template-path contracts (revision factory)', () => {
  type PostsShape = ContractImplementation<typeof adminPostsContract>
  type PostsDraftPath = (typeof adminPostsContract.saveDraft)['~orpc']['meta']['route']['path']
  type PagesDraftPath = (typeof adminPagesContract.saveDraft)['~orpc']['meta']['route']['path']

  it('brands the posts and pages revision contracts with their exact base paths', () => {
    const _posts: PostsShape = adminPostsRouter
    const mounted: PostsShape = apiRouter.admin.posts
    expectTypeOf<PostsDraftPath>().toEqualTypeOf<'/admin/posts/save-draft'>()
    expectTypeOf<PagesDraftPath>().toEqualTypeOf<'/admin/pages/save-draft'>()
    // @ts-expect-error — the posts draft is not branded with the pages path
    expectTypeOf<PostsDraftPath>().toEqualTypeOf<'/admin/pages/save-draft'>()
    // @ts-expect-error — not widened to `/${string}/save-draft`
    expectTypeOf<PostsDraftPath>().toEqualTypeOf<`/${string}/save-draft`>()
    expect(adminPostsRouter.saveDraft['~orpc'].meta.route).toEqual(adminPostsContract.saveDraft['~orpc'].meta.route)
    expect(adminPostsRouter.saveDraft['~orpc'].inputSchemas![0]).toBe(
      adminPostsContract.saveDraft['~orpc'].inputSchemas![0],
    )
    expect(adminPostsRouter.saveDraft['~orpc'].outputSchemas![0]).toBe(
      adminPostsContract.saveDraft['~orpc'].outputSchemas![0],
    )
    expect(mounted.saveDraft['~orpc'].meta.route).toEqual(adminPostsContract.saveDraft['~orpc'].meta.route)
    expect(mounted.publishLatest['~orpc'].meta.route).toEqual(adminPostsContract.publishLatest['~orpc'].meta.route)
  })
})

import type { NoMeta, ProcedureRouteOf, RpcProcedureMeta } from '@kobato/api/rpc/define-procedure'
import type { InferContractRouterInputs, InferContractRouterOutputs } from '@orpc/contract'

import { likeDecreaseOutput, likeIncreaseInput, likeIncreaseOutput } from '@kobato/api/contracts/public/likes'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { defineProcedure, kobatoMeta, routeMeta } from '@kobato/api/rpc/define-procedure'
import { KOBATO_PROCEDURE_ERRORS } from '@kobato/api/rpc/error-map'
import { oc, ProcedureContract } from '@orpc/contract'
import { describe, expect, expectTypeOf, it } from 'vitest'
import z from 'zod'

const countOutput = z.object({ likes: z.int().nonnegative() })
const notASchema = { key: z.string().trim() }

const increase = defineProcedure({ method: 'POST', path: '/likes/increase' })
  .input(likeIncreaseInput)
  .output(likeIncreaseOutput)
const count = defineProcedure({ method: 'GET', path: '/likes/count' }).output(countOutput)
const noop = defineProcedure({ method: 'DELETE', path: '/likes/noop' })

const PROCEDURES = [
  ['increase', increase, { method: 'POST', path: '/likes/increase' }],
  ['count', count, { method: 'GET', path: '/likes/count' }],
  ['noop', noop, { method: 'DELETE', path: '/likes/noop' }],
] as const

describe('defineProcedure runtime', () => {
  it('yields native oRPC contract procedures', () => {
    for (const [, procedure] of PROCEDURES) {
      expect(procedure instanceof ProcedureContract).toBe(true)
    }
  })

  it.each(PROCEDURES)('%s stores the declared route verbatim', (_key, procedure, route) => {
    expect(procedure['~orpc'].meta.route).toEqual(route)
    expect(procedure['~orpc'].meta.route.method).toBe(route.method)
    expect(procedure['~orpc'].meta.route.path).toBe(route.path)
  })

  it('keeps the contract schemas by reference and leaves absent stages undefined', () => {
    expect(increase['~orpc'].inputSchemas).toEqual([likeIncreaseInput])
    expect(increase['~orpc'].outputSchemas).toEqual([likeIncreaseOutput])
    expect(count['~orpc'].inputSchemas).toBeUndefined()
    expect(count['~orpc'].outputSchemas).toEqual([countOutput])
    expect(noop['~orpc'].inputSchemas).toBeUndefined()
    expect(noop['~orpc'].outputSchemas).toBeUndefined()
    expect(increase['~orpc'].errorMap).toEqual(KOBATO_PROCEDURE_ERRORS)
    expect(increase['~orpc'].meta.kobato).toEqual({})
  })

  it('matches what the plain oc.meta chain produces for the same declaration', () => {
    const plain = oc
      .meta(routeMeta({ method: 'POST', path: '/likes/increase' }), kobatoMeta({}))
      .errors(KOBATO_PROCEDURE_ERRORS)
      .input(likeIncreaseInput)
      .output(likeIncreaseOutput)
    expect(increase['~orpc'].meta).toEqual(plain['~orpc'].meta)
    expect(increase['~orpc'].inputSchemas![0]).toBe(plain['~orpc'].inputSchemas![0])
    expect(increase['~orpc'].outputSchemas![0]).toBe(plain['~orpc'].outputSchemas![0])
    expect(increase['~orpc'].errorMap).toEqual(plain['~orpc'].errorMap)
  })

  it('validates input and output through the referenced schemas', () => {
    const inputSchema = unsafeCast<z.ZodType>(increase['~orpc'].inputSchemas![0])
    const outputSchema = unsafeCast<z.ZodType>(increase['~orpc'].outputSchemas![0])
    const countSchema = unsafeCast<z.ZodType>(count['~orpc'].outputSchemas![0])
    expect(inputSchema.parse({ key: 'post:1' })).toEqual({ key: 'post:1' })
    expect(inputSchema.safeParse({}).success).toBe(false)
    expect(outputSchema.parse({ key: 'post:1', likes: 3 })).toEqual({ key: 'post:1', likes: 3 })
    expect(outputSchema.safeParse({ key: 'post:1', likes: -1 }).success).toBe(false)
    expect(countSchema.parse({ likes: 0 })).toEqual({ likes: 0 })
    expect(countSchema.safeParse({ likes: 'many' }).success).toBe(false)
    expect(likeDecreaseOutput.safeParse({ key: 'post:1', likes: 1 }).success).toBe(true)
  })
})

describe('defineProcedure types', () => {
  it('pins the method and path literals on the route brand for every chain shape', () => {
    expectTypeOf(increase['~orpc'].meta.route.method).toEqualTypeOf<'POST'>()
    expectTypeOf(increase['~orpc'].meta.route.path).toEqualTypeOf<'/likes/increase'>()
    expectTypeOf(count['~orpc'].meta.route.method).toEqualTypeOf<'GET'>()
    expectTypeOf(count['~orpc'].meta.route.path).toEqualTypeOf<'/likes/count'>()
    expectTypeOf(noop['~orpc'].meta.route.method).toEqualTypeOf<'DELETE'>()
    expectTypeOf(noop['~orpc'].meta.route.path).toEqualTypeOf<'/likes/noop'>()
    expectTypeOf<ProcedureRouteOf<typeof increase>>().toEqualTypeOf<{ method: 'POST'; path: '/likes/increase' }>()
    // @ts-expect-error — the method literal is part of the brand
    const _wrongMethod: 'GET' = increase['~orpc'].meta.route.method
    // @ts-expect-error — the path literal is part of the brand
    const _wrongPath: '/likes/decrease' = increase['~orpc'].meta.route.path
  })

  it('keeps the input and output schema types flowing into oRPC inference', () => {
    type CountInputs = InferContractRouterInputs<typeof count>
    // oxlint-disable-next-line typescript/no-invalid-void-type
    expectTypeOf<CountInputs>().toEqualTypeOf<void>()
    expectTypeOf<InferContractRouterInputs<typeof increase>>().toEqualTypeOf<{ key: string }>()
    expectTypeOf<InferContractRouterOutputs<typeof increase>>().toEqualTypeOf<{
      key: string
      likes: number
      token?: string | undefined
    }>()
    expectTypeOf<InferContractRouterOutputs<typeof count>>().toEqualTypeOf<{ likes: number }>()
    // @ts-expect-error — input shape comes from likeIncreaseInput
    expectTypeOf<InferContractRouterInputs<typeof increase>>().toEqualTypeOf<{ key: number }>()
    // @ts-expect-error — output shape comes from countOutput
    expectTypeOf<InferContractRouterOutputs<typeof count>>().toEqualTypeOf<{ likes: string }>()
  })

  it('rejects routes that are not a verb plus a rooted path, and non-schema stages', () => {
    // @ts-expect-error — method must be an HTTP verb
    defineProcedure({ method: 'FETCH', path: '/likes/increase' })
    // @ts-expect-error — path must be rooted
    defineProcedure({ method: 'POST', path: 'likes/increase' })
    // @ts-expect-error — path is required alongside the method
    defineProcedure({ method: 'POST' })
    // @ts-expect-error — input must be a schema
    defineProcedure({ method: 'POST', path: '/likes/increase' }).input(notASchema)
    // @ts-expect-error — output must be a schema
    defineProcedure({ method: 'POST', path: '/likes/increase' }).output({ likes: 1 })
    expect(true).toBe(true)
  })

  it('reports no brand for plain oc procedures', () => {
    const plain = oc.output(likeIncreaseOutput)
    expectTypeOf<ProcedureRouteOf<typeof plain>>().toEqualTypeOf<unknown>()
    expectTypeOf<ProcedureRouteOf<typeof countOutput>>().toEqualTypeOf<unknown>()
  })

  it('keeps a generic base path as a placeholder so call sites get the exact literal', () => {
    function family<const TBase extends string>(base: `/${TBase}`) {
      return defineProcedure({ method: 'POST', path: `${base}/save-draft` })
        .input(likeIncreaseInput)
        .output(likeIncreaseOutput)
    }
    const posts = family('/admin/posts')
    const pages = family('/admin/pages')
    expectTypeOf(posts['~orpc'].meta.route.method).toEqualTypeOf<'POST'>()
    expectTypeOf(posts['~orpc'].meta.route.path).toEqualTypeOf<'/admin/posts/save-draft'>()
    expectTypeOf(pages['~orpc'].meta.route.path).toEqualTypeOf<'/admin/pages/save-draft'>()
    expectTypeOf<InferContractRouterInputs<typeof posts>>().toEqualTypeOf<{ key: string }>()
    // @ts-expect-error — the generic is instantiated, not widened to `/${string}/save-draft`
    expectTypeOf<(typeof posts)['~orpc']['meta']['route']['path']>().toEqualTypeOf<`/${string}/save-draft`>()
    // @ts-expect-error — the pages base is a different literal
    expectTypeOf<(typeof posts)['~orpc']['meta']['route']['path']>().toEqualTypeOf<'/admin/pages/save-draft'>()
    expect(posts['~orpc'].meta.route).toEqual({ method: 'POST', path: '/admin/posts/save-draft' })
    expect(pages['~orpc'].meta.route).toEqual({ method: 'POST', path: '/admin/pages/save-draft' })
    expect(posts['~orpc'].inputSchemas![0]).toBe(likeIncreaseInput)
  })
})

describe('defineProcedure publicRead metadata', () => {
  const read = defineProcedure({ method: 'GET', path: '/content/home' }, { publicRead: true })
    .input(likeIncreaseInput)
    .output(likeIncreaseOutput)
  const readOutputOnly = defineProcedure({ method: 'GET', path: '/github/avatar' }, { publicRead: true }).output(
    likeIncreaseOutput,
  )

  it('writes the marker through the kobato meta plugin, preserved by input/output links', () => {
    expect(read['~orpc'].meta.kobato).toEqual({ publicRead: true })
    expect(read['~orpc'].meta.kobato.publicRead).toBe(true)
    expect(readOutputOnly['~orpc'].meta.kobato).toEqual({ publicRead: true })
    const plain = oc
      .meta(routeMeta({ method: 'GET', path: '/content/home' }), kobatoMeta({ publicRead: true }))
      .input(likeIncreaseInput)
      .output(likeIncreaseOutput)
    expect(read['~orpc'].meta).toEqual(plain['~orpc'].meta)
  })

  it('leaves the route brand and referenced schemas untouched by the marker', () => {
    expect(read['~orpc'].meta.route).toEqual({ method: 'GET', path: '/content/home' })
    expect(read['~orpc'].inputSchemas![0]).toBe(likeIncreaseInput)
    expect(read['~orpc'].outputSchemas![0]).toBe(likeIncreaseOutput)
    expect(read instanceof ProcedureContract).toBe(true)
  })

  it('pins the literal meta type through every chain shape and keeps the unmarked default', () => {
    expectTypeOf(read['~orpc'].meta.kobato).toExtend<RpcProcedureMeta>()
    expectTypeOf(read['~orpc'].meta.kobato.publicRead).toEqualTypeOf<true>()
    expectTypeOf(readOutputOnly['~orpc'].meta.kobato.publicRead).toEqualTypeOf<true>()
    expectTypeOf(increase['~orpc'].meta.kobato).toEqualTypeOf<NoMeta>()
    // @ts-expect-error — the marker is the literal true, never a widened boolean
    expectTypeOf(read['~orpc'].meta.kobato.publicRead).toEqualTypeOf<boolean>()
    // @ts-expect-error — the option accepts only the literal true
    defineProcedure({ method: 'GET', path: '/content/other' }, { publicRead: 1 })
    // @ts-expect-error — the option accepts only the literal true, not false
    defineProcedure({ method: 'GET', path: '/content/other' }, { publicRead: false })
  })
})

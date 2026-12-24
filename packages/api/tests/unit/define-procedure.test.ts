import type { InferContractRouterInputs, InferContractRouterOutputs } from '@orpc/contract'

import { likeDecreaseOutput, likeIncreaseInput, likeIncreaseOutput } from '@kobato/api/contracts/public/likes'
import { getKobatoMeta, httpMethodOfProcedure, defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'
import { KOBATO_PROCEDURE_ERRORS } from '@kobato/api/rpc/error-map'
import { ProcedureContract } from '@orpc/contract'
import { describe, expect, expectTypeOf, it } from 'vitest'
import z from 'zod'

const countOutput = z.object({ likes: z.int().nonnegative() })
const notASchema = { key: z.string().trim() }

const increase = defineMutation().input(likeIncreaseInput).output(likeIncreaseOutput)
const count = defineQuery().output(countOutput)

describe('defineQuery and defineMutation', () => {
  it('yields native oRPC contract procedures with declared http method and error map', () => {
    expect(increase instanceof ProcedureContract).toBe(true)
    expect(count instanceof ProcedureContract).toBe(true)
    expect(httpMethodOfProcedure(increase)).toBe('POST')
    expect(httpMethodOfProcedure(count)).toBe('GET')
    expect(getKobatoMeta(increase)).toEqual({ httpMethod: 'POST' })
    expect(increase['~orpc'].errorMap).toEqual(KOBATO_PROCEDURE_ERRORS)
  })

  it('keeps the contract schemas by reference and leaves absent stages undefined', () => {
    expect(increase['~orpc'].inputSchemas).toEqual([likeIncreaseInput])
    expect(increase['~orpc'].outputSchemas).toEqual([likeIncreaseOutput])
    expect(count['~orpc'].inputSchemas).toBeUndefined()
    expect(count['~orpc'].outputSchemas).toEqual([countOutput])
  })

  it('validates input and output through the referenced schemas', () => {
    expect(increase['~orpc'].inputSchemas![0]).toBe(likeIncreaseInput)
    expect(likeIncreaseInput.parse({ key: 'post:1' })).toEqual({ key: 'post:1' })
    expect(likeIncreaseInput.validate({})).toBe(false)
    expect(likeIncreaseOutput.parse({ key: 'post:1', likes: 3 })).toEqual({ key: 'post:1', likes: 3 })
    expect(likeIncreaseOutput.validate({ key: 'post:1', likes: -1 })).toBe(false)
    expect(countOutput.parse({ likes: 0 })).toEqual({ likes: 0 })
    expect(countOutput.validate({ likes: 'many' })).toBe(false)
    expect(likeDecreaseOutput.safeParse({ key: 'post:1', likes: 1 }).success).toBe(true)
  })

  it('flows input and output schema types into oRPC inference', () => {
    expectTypeOf<InferContractRouterInputs<typeof increase>>().toEqualTypeOf<{ key: string }>()
    expectTypeOf<InferContractRouterOutputs<typeof increase>>().toEqualTypeOf<{
      key: string
      likes: number
      token?: string | undefined
    }>()
    // @ts-expect-error — input shape comes from likeIncreaseInput
    expectTypeOf<InferContractRouterInputs<typeof increase>>().toEqualTypeOf<{ key: number }>()
    // @ts-expect-error — output shape comes from countOutput
    expectTypeOf<InferContractRouterOutputs<typeof count>>().toEqualTypeOf<{ likes: string }>()
  })

  it('rejects non-schema stages and invalid limit options', () => {
    // @ts-expect-error — input must be a schema
    defineMutation().input(notASchema)
    // @ts-expect-error — output must be a schema
    defineMutation().output({ likes: 1 })
    expect(() => defineMutation({ requestTimeoutMs: 0 })).toThrow(RangeError)
    expect(() => defineMutation({ requestTimeoutMs: 1.5 })).toThrow(RangeError)
    expect(() => defineQuery({ requestBodyLimit: { maxBytes: 0, messageKey: 'error.api.payloadTooLarge' } })).toThrow(
      RangeError,
    )
  })
})

describe('procedure metadata options', () => {
  const read = defineQuery({ publicRead: true }).input(likeIncreaseInput).output(likeIncreaseOutput)

  it('stores options in kobato meta with httpMethod alongside', () => {
    expect(getKobatoMeta(read)).toEqual({ publicRead: true, httpMethod: 'GET' })
    expect(read['~orpc'].meta.kobato).toEqual({ publicRead: true, httpMethod: 'GET' })
  })

  it('keeps the literal true marker type in the options interface', () => {
    expectTypeOf(read['~orpc'].errorMap).toEqualTypeOf(KOBATO_PROCEDURE_ERRORS)
    // @ts-expect-error — publicRead is a literal true marker, never a widened boolean
    const _badFlag: Parameters<typeof defineQuery>[0] = { publicRead: false }
    expect(_badFlag).toBeDefined()
  })
})

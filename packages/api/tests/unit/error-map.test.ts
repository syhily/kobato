import type { ORPCErrorFromErrorMap } from '@orpc/contract'

import { defineProcedure } from '@kobato/api/rpc/define-procedure'
import { apiErrorDataSchema, KOBATO_PROCEDURE_ERRORS } from '@kobato/api/rpc/error-map'
import { COMMON_ERROR_STATUSES } from '@orpc/client'
import { describe, expect, expectTypeOf, it } from 'vitest'
import z from 'zod'

const contract = {
  ping: defineProcedure({ method: 'POST', path: '/error-map/ping' }).input(z.object({})).output(z.string().trim()),
}

describe('rpc/error-map — the shared procedure error declaration', () => {
  it('declares an error for every common code, all sharing the wire data schema', () => {
    const declared = Object.keys(KOBATO_PROCEDURE_ERRORS).sort()
    expect(declared).toEqual(Object.keys(COMMON_ERROR_STATUSES).sort())
    for (const item of Object.values(KOBATO_PROCEDURE_ERRORS)) {
      expect(item).toEqual({ data: apiErrorDataSchema })
    }
  })

  it('flows the error map onto every defineProcedure contract', () => {
    expect(contract.ping['~orpc'].errorMap.TOO_MANY_REQUESTS).toEqual({ data: apiErrorDataSchema })
    expect(contract.ping['~orpc'].errorMap.NOT_FOUND).toEqual({ data: apiErrorDataSchema })
  })

  it('narrows the client error union to the declared codes with typed data', () => {
    type ClientError = ORPCErrorFromErrorMap<(typeof contract.ping)['~orpc']['errorMap']>
    type TooManyRequests = Extract<ClientError, { code: 'TOO_MANY_REQUESTS' }>
    type NotFound = Extract<ClientError, { code: 'NOT_FOUND' }>
    expectTypeOf<ClientError['code']>().toEqualTypeOf<keyof typeof COMMON_ERROR_STATUSES>()
    expectTypeOf<TooManyRequests['data']>().toEqualTypeOf<z.output<typeof apiErrorDataSchema>>()
    expectTypeOf<NotFound['data']>().toEqualTypeOf<z.output<typeof apiErrorDataSchema>>()
    expectTypeOf<Extract<ClientError, { code: 'RATE_LIMITED' }>>().toEqualTypeOf<never>()
    expectTypeOf<Extract<ClientError, { code: 'INTERNAL' }>>().toEqualTypeOf<never>()
  })
})

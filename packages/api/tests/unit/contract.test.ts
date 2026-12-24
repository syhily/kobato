import type { AnyProcedureContract } from '@orpc/contract'

import { apiContract } from '@kobato/api/contract'
import {
  likeDecreaseInput,
  likeIncreaseInput,
  likeIncreaseOutput,
  likeValidateInput,
} from '@kobato/api/contracts/public/likes'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { getKobatoMeta } from '@kobato/api/rpc/define-procedure'
import { likesContract } from '@kobato/api/rpc/public/likes'
import { ProcedureContract } from '@orpc/contract'
import { describe, expect, it } from 'vitest'

const LIKES_ROUTES = {
  increase: { method: 'POST' },
  decrease: { method: 'POST' },
  validate: { method: 'GET' },
} as const

function contractProcedures(router: Record<string, unknown>): Record<string, AnyProcedureContract> {
  return unsafeCast<Record<string, AnyProcedureContract>>(router)
}

describe('likesContract shape', () => {
  it('exposes exactly the three procedures under their stable keys', () => {
    expect(Object.keys(likesContract)).toEqual(['increase', 'decrease', 'validate'])
    for (const procedure of Object.values(likesContract)) {
      expect(procedure instanceof ProcedureContract).toBe(true)
    }
  })

  it.each(Object.entries(LIKES_ROUTES))('%s pins the http method', (key, route) => {
    expect(getKobatoMeta(likesContract[unsafeCast<keyof typeof likesContract>(key)])?.httpMethod).toBe(route.method)
  })

  it('composes the @kobato/api/contracts schemas by reference, never a copy', () => {
    expect(likesContract.increase['~orpc'].inputSchemas![0]).toBe(likeIncreaseInput)
    expect(likesContract.increase['~orpc'].outputSchemas![0]).toBe(likeIncreaseOutput)
    expect(likesContract.decrease['~orpc'].inputSchemas![0]).toBe(likeDecreaseInput)
    expect(likesContract.validate['~orpc'].inputSchemas![0]).toBe(likeValidateInput)
  })

  it('keeps the contracts schemas behaviorally intact', () => {
    expect(likeIncreaseInput.safeParse({ key: 'post:1' }).success).toBe(true)
    expect(likeIncreaseInput.safeParse({}).success).toBe(false)
    expect(likeDecreaseInput.safeParse({ key: 'post:1' }).success).toBe(false)
    expect(likeDecreaseInput.safeParse({ key: 'post:1', token: 'tok' }).success).toBe(true)
    expect(likeValidateInput.safeParse({ key: 'post:1', token: 'tok' }).success).toBe(true)
    expect(likeIncreaseOutput.parse({ key: 'post:1', likes: 2 })).toEqual({ key: 'post:1', likes: 2 })
  })
})

describe('apiContract composition', () => {
  it('composes exactly the public, account, and admin groups', () => {
    expect(Object.keys(apiContract)).toEqual(['public', 'account', 'admin'])
    expect(Object.keys(apiContract.public)).toEqual([
      'content',
      'comments',
      'likes',
      'friends',
      'newsletter',
      'webmentions',
      'avatar',
      'github',
      'images',
      'music',
      'branding',
      'fonts',
      'storage',
      'analytics',
      'observability',
      'feeds',
      'sitemap',
    ])
    expect(Object.keys(apiContract.admin)).toHaveLength(26)
  })

  it('composes the very same procedure objects as the domain module', () => {
    const procedures = contractProcedures(unsafeCast<Record<string, unknown>>(apiContract.public.likes))
    expect(procedures.increase).toBe(likesContract.increase)
    expect(procedures.decrease).toBe(likesContract.decrease)
    expect(procedures.validate).toBe(likesContract.validate)
  })

  it('keeps non-account domains out of the account group and mounts viewer-session notifications', () => {
    expect('likes' in apiContract.account).toBe(false)
    expect('friends' in apiContract.account).toBe(false)
    expect('notifications' in apiContract.account).toBe(true)
    expect('newsletter' in apiContract.account).toBe(false)
  })
})

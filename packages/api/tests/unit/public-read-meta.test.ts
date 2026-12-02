import type { NoMeta, RpcProcedureMeta } from '@kobato/api/rpc/define-procedure'

import { accountContract } from '@kobato/api/account-contract'
import { adminContract } from '@kobato/api/admin-contract'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { publicContract } from '@kobato/api/public-contract'
import { ProcedureContract } from '@orpc/contract'
import { describe, expect, expectTypeOf, it } from 'vitest'

const PUBLIC_READ_KEYS: readonly string[] = [
  'content.bootstrap',
  'content.home',
  'content.posts.list',
  'content.posts.bySlug',
  'content.pages.bySlug',
  'content.comments.byKey',
  'content.search',
  'content.categories.list',
  'content.archives',
  'comments.loadComments',
  'webmentions.list',
  'avatar.find',
  'github.avatar',
  'github.release',
  'images.resolveThumbhash',
  'music.get',
  'observability.rumStatus',
  'feeds.rss',
  'feeds.atom',
  'sitemap.xml',
  'images.og',
  'images.calendar',
  'avatar.image',
  'branding.asset',
  'fonts.embedded',
  'storage.object',
]

function leavesOf(tree: Record<string, unknown>, prefix = ''): Map<string, unknown> {
  const leaves = new Map<string, unknown>()
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === '' ? key : `${prefix}.${key}`
    if (value instanceof ProcedureContract) {
      leaves.set(path, value)
    } else if (typeof value === 'object' && value !== null) {
      for (const [nestedPath, nestedLeaf] of leavesOf(unsafeCast<Record<string, unknown>>(value), path)) {
        leaves.set(nestedPath, nestedLeaf)
      }
    }
  }
  return leaves
}

function publicReadMetaOf(leaf: unknown): unknown {
  return unsafeCast<{ '~orpc': { meta: { kobato?: { publicRead?: unknown } } } }>(leaf)['~orpc'].meta.kobato?.publicRead
}

describe('publicRead metadata on the contract tree', () => {
  it('marks exactly the frozen twenty-six public leaves — no more, no fewer', () => {
    const marked = [...leavesOf(publicContract).entries()]
      .filter(([, leaf]) => publicReadMetaOf(leaf) === true)
      .map(([key]) => key)
      .sort()
    expect(marked).toEqual([...PUBLIC_READ_KEYS].sort())
  })

  it.each(PUBLIC_READ_KEYS)('pins the frozen key %s at a real publicContract procedure', (key) => {
    const leaf = [...leavesOf(publicContract).entries()].find(([path]) => path === key)?.[1]
    expect(leaf, `${key} must resolve to a contract procedure`).toBeDefined()
    expect(leaf instanceof ProcedureContract).toBe(true)
    expect(publicReadMetaOf(leaf)).toBe(true)
  })

  it.each(['comments.getRaw', 'comments.myComments', 'comments.replyComment', 'comments.edit', 'comments.revokeToken'])(
    'keeps the token read / comment mutation %s unmarked',
    (key) => {
      const leaf = [...leavesOf(publicContract).entries()].find(([path]) => path === key)?.[1]
      expect(leaf, `${key} must resolve to a contract procedure`).toBeDefined()
      expect(publicReadMetaOf(leaf)).toBeUndefined()
    },
  )

  it('marks no account or admin leaf at all', () => {
    const offenders = [...leavesOf(accountContract).entries(), ...leavesOf(adminContract).entries()]
      .filter(([, leaf]) => publicReadMetaOf(leaf) !== undefined)
      .map(([key]) => key)
    expect(offenders).toEqual([])
  })

  it('pins the literal meta type on a marked and an unmarked procedure', () => {
    expectTypeOf(publicContract.content.home['~orpc'].meta.kobato).toExtend<RpcProcedureMeta>()
    expectTypeOf(publicContract.content.home['~orpc'].meta.kobato.publicRead).toEqualTypeOf<true>()
    expectTypeOf(publicContract.comments.getRaw['~orpc'].meta.kobato).toEqualTypeOf<NoMeta>()
    // @ts-expect-error — eligibility is the literal true, not a widened boolean
    expectTypeOf(publicContract.content.home['~orpc'].meta.kobato.publicRead).toEqualTypeOf<boolean>()
  })
})

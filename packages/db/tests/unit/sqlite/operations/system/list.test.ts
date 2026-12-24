import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { SQL, isNull } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import { image } from '../../../../../src/sqlite/schema/media'

function createFakeQuery(rows: unknown[]) {
  const calls: Array<[string, number]> = []
  class FakePageQuery extends Promise<unknown[]> {
    static get [Symbol.species]() {
      return Promise
    }

    constructor() {
      super((resolve) => {
        queueMicrotask(() => resolve(rows))
      })
    }
    limit(count: number): this {
      calls.push(['limit', count])
      return this
    }
    offset(count: number): this {
      calls.push(['offset', count])
      return this
    }
  }
  return {
    query: unsafeCast<Parameters<typeof import('../../../../../src/sqlite/operations/system/list').applyPage>[0]>(
      new FakePageQuery(),
    ),
    calls,
  }
}

describe('infra/db/operations/list — assembleWhere', () => {
  it('returns undefined for an empty conditions array', async () => {
    const { assembleWhere } = await import('../../../../../src/sqlite/operations/system/list')
    expect(assembleWhere([])).toBeUndefined()
  })

  it('returns the single condition verbatim', async () => {
    const { assembleWhere } = await import('../../../../../src/sqlite/operations/system/list')
    const condition = isNull(image.deletedAt)
    expect(assembleWhere([condition])).toBe(condition)
  })

  it('wraps multiple conditions in a conjunction', async () => {
    const { assembleWhere } = await import('../../../../../src/sqlite/operations/system/list')
    const result = assembleWhere([isNull(image.deletedAt), isNull(image.updatedAt)])
    expect(result).toBeInstanceOf(SQL)
  })
})

describe('infra/db/operations/list — applyPage', () => {
  it('returns rows from the builder untouched when no page is given', async () => {
    const { applyPage } = await import('../../../../../src/sqlite/operations/system/list')
    const { query, calls } = createFakeQuery([{ id: 1 }])
    expect(await applyPage(query, {})).toEqual([{ id: 1 }])
    expect(calls).toEqual([])
  })

  it('applies limit and offset', async () => {
    const { applyPage } = await import('../../../../../src/sqlite/operations/system/list')
    const { query, calls } = createFakeQuery([])
    await applyPage(query, { limit: 10, offset: 5 })
    expect(calls).toEqual([
      ['limit', 10],
      ['offset', 5],
    ])
  })

  it('applies only limit when offset is 0', async () => {
    const { applyPage } = await import('../../../../../src/sqlite/operations/system/list')
    const { query, calls } = createFakeQuery([])
    await applyPage(query, { limit: 10, offset: 0 })
    expect(calls).toEqual([['limit', 10]])
  })

  it('applies only offset when limit is undefined', async () => {
    const { applyPage } = await import('../../../../../src/sqlite/operations/system/list')
    const { query, calls } = createFakeQuery([])
    await applyPage(query, { offset: 5 })
    expect(calls).toEqual([['offset', 5]])
  })

  it('ignores a non-positive offset on its own', async () => {
    const { applyPage } = await import('../../../../../src/sqlite/operations/system/list')
    const { query, calls } = createFakeQuery([])
    await applyPage(query, { offset: 0 })
    expect(calls).toEqual([])
  })
})

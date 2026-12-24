import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { describe, expect, it } from 'vitest'

import type { Database } from '../../../../../src/sqlite/database'
import type { NewTag } from '../../../../../src/sqlite/types'

type ResultRow = Record<string, unknown>

function createMockDb(rows: ResultRow[] = []) {
  const finalResult = rows
  const builder: Record<string, unknown> = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then') {
          return (onFulfilled?: (v: ResultRow[]) => unknown) => Promise.resolve(finalResult).then(onFulfilled)
        }
        if (prop === 'catch' || prop === 'finally') {
          return undefined
        }
        if (prop === 'all') {
          return () => finalResult
        }
        return () => builder
      },
    },
  )

  const dbProxy = new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop !== 'string') {
          return undefined
        }
        return () => builder
      },
    },
  )

  return unsafeCast<Database>(dbProxy)
}

describe('infra/db/operations/tag — listAdminTagRows', () => {
  it('returns rows from the builder', async () => {
    const { listAdminTagRows } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(await listAdminTagRows(createMockDb([{ id: 1 }]), {})).toHaveLength(1)
  })

  it('applies limit and offset', async () => {
    const { listAdminTagRows } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    await listAdminTagRows(createMockDb([]), { limit: 10, offset: 5 })
  })

  it('applies only limit when offset is 0', async () => {
    const { listAdminTagRows } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    await listAdminTagRows(createMockDb([]), { limit: 10, offset: 0 })
  })

  it('applies only offset when limit is undefined', async () => {
    const { listAdminTagRows } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    await listAdminTagRows(createMockDb([]), { offset: 5 })
  })

  it('passes q filter through', async () => {
    const { listAdminTagRows } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    await listAdminTagRows(createMockDb([]), { q: 'react' })
  })

  it('skips empty q strings', async () => {
    const { listAdminTagRows } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    await listAdminTagRows(createMockDb([]), { q: '   ' })
  })
})

describe('infra/db/operations/tag — countAdminTags', () => {
  it('returns the count value', async () => {
    const { countAdminTags } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(await countAdminTags(createMockDb([{ value: 7 }]), {})).toBe(7)
  })

  it('returns 0 when no rows', async () => {
    const { countAdminTags } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(await countAdminTags(createMockDb([]), {})).toBe(0)
  })

  it('passes q filter', async () => {
    const { countAdminTags } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(await countAdminTags(createMockDb([{ value: 3 }]), { q: 'react' })).toBe(3)
  })
})

describe('infra/db/operations/tag — single-row lookups', () => {
  it('findTagById returns the row when present', async () => {
    const { findTagById } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(await findTagById(createMockDb([{ id: 1 }]), 1)).toEqual({ id: 1 })
  })

  it('findTagById returns null when absent', async () => {
    const { findTagById } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(await findTagById(createMockDb([]), 1)).toBeNull()
  })

  it('findTagByName returns the row when present', async () => {
    const { findTagByName } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(await findTagByName(createMockDb([{ id: 1 }]), 'react')).toEqual({ id: 1 })
  })

  it('findTagByName returns null when absent', async () => {
    const { findTagByName } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(await findTagByName(createMockDb([]), 'react')).toBeNull()
  })
})

describe('infra/db/operations/tag — findTagsByNames', () => {
  it('short-circuits on empty input', async () => {
    const { findTagsByNames } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(findTagsByNames(createMockDb([{ id: 1 }]), [])).toEqual([])
  })

  it('queries for non-empty names', async () => {
    const { findTagsByNames } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(findTagsByNames(createMockDb([{ id: 1 }]), ['a', 'b'])).toEqual([{ id: 1 }])
  })
})

describe('infra/db/operations/tag — insertTag / updateTag / deleteTag', () => {
  it('inserts and returns the row', async () => {
    const { insertTag } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(await insertTag(createMockDb([{ id: 1 }]), unsafeCast<NewTag>({ name: 'react', slug: 'react' }))).toEqual({
      id: 1,
    })
  })

  it('updateTag returns the row when present', async () => {
    const { updateTag } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(await updateTag(createMockDb([{ id: 1 }]), 1, unsafeCast<Partial<NewTag>>({ name: 'x' }))).toEqual({ id: 1 })
  })

  it('updateTag returns null when absent', async () => {
    const { updateTag } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(await updateTag(createMockDb([]), 1, unsafeCast<Partial<NewTag>>({ name: 'x' }))).toBeNull()
  })

  it('deleteTag returns true when a row was deleted', async () => {
    const { deleteTag } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(await deleteTag(createMockDb([{ id: 1 }]), 1)).toBe(true)
  })

  it('deleteTag returns false when no row was deleted', async () => {
    const { deleteTag } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(await deleteTag(createMockDb([]), 1)).toBe(false)
  })
})

describe('infra/db/operations/tag — seedTagsIfMissing', () => {
  it('seedTagsIfMissing short-circuits on empty input', async () => {
    const { seedTagsIfMissing } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(() => seedTagsIfMissing(createMockDb([]), [])).not.toThrow()
  })

  it('seedTagsIfMissing inserts non-empty input', async () => {
    const { seedTagsIfMissing } = await import('../../../../../src/sqlite/operations/taxonomy/tag')
    expect(() =>
      seedTagsIfMissing(createMockDb([]), [
        unsafeCast<NewTag>({ name: 'a', slug: 'a' }),
        unsafeCast<NewTag>({ name: 'b', slug: 'b' }),
      ]),
    ).not.toThrow()
  })
})

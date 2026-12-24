import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Database } from '../../../../../src/sqlite/database'

class FakeQuery extends Promise<unknown[]> {
  static get [Symbol.species]() {
    return Promise
  }

  rows: unknown[] = []
  private resolveValue: unknown = null

  constructor() {
    super((resolve) => {
      queueMicrotask(() => {
        resolve(this.resolveValue !== null ? [this.resolveValue] : this.rows)
      })
    })
  }

  select(): this {
    return this
  }
  insert(): this {
    return this
  }
  update(): this {
    return this
  }
  delete(): this {
    return this
  }
  from(): this {
    return this
  }
  where(): this {
    return this
  }
  limit(): this {
    return this
  }
  groupBy(): this {
    return this
  }
  inArray(): this {
    return this
  }
  set(): this {
    return this
  }
  values(values: unknown): this {
    this.resolveValue = Array.isArray(values) ? values[0] : values
    return this
  }
  returning(): this {
    return this
  }
  all(): unknown[] {
    return this.rows
  }
  run(): { changes: number; lastInsertRowid: number } {
    return { changes: 1, lastInsertRowid: 1 }
  }

  withRows(rows: unknown[]): this {
    this.rows = rows
    return this
  }
}

function fakeDb(rows: unknown[] = []): Database {
  const query = new FakeQuery().withRows(rows)
  return unsafeCast<Database>({
    select: () => query.select(),
    insert: () => query.insert(),
    update: () => query.update(),
    delete: () => query.delete(),
    transaction: (fn: (tx: Database) => unknown) => fn(fakeDb(rows)),
  })
}

import {
  commentCountsByOwnerIds,
  consumeLikeAndDecrement,
  existsActiveLikeToken,
  metricVoteUp,
  metricsByOwnerIds,
  purgeOldLikeTokens,
  recordLikeAndCount,
} from '../../../../../src/sqlite/operations/engagement/like'

describe('like operations', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('records a like and returns the new count', async () => {
    const db = fakeDb([{ voteUp: 5 }])
    const count = await recordLikeAndCount(db, 'token', { type: 'post', ownerId: 1 })
    expect(count).toBe(5)
  })

  it('consumes an active like token', async () => {
    const db = fakeDb([{ id: 1 }])
    const consumed = consumeLikeAndDecrement(db, { type: 'post', ownerId: 1 }, 'token')
    expect(consumed).toBe(true)
  })

  it('returns false when no token is consumed', async () => {
    const db = fakeDb([])
    const consumed = consumeLikeAndDecrement(db, { type: 'post', ownerId: 1 }, 'token')
    expect(consumed).toBe(false)
  })

  it('reads the current vote-up count', async () => {
    const db = fakeDb([{ like: 10 }])
    const count = await metricVoteUp(db, { type: 'post', ownerId: 1 })
    expect(count).toBe(10)
  })

  it('returns metrics by owner ids', async () => {
    const db = fakeDb([{ type: 'post', ownerId: 1, publicId: 'p1', like: 5, view: 100 }])
    const rows = await metricsByOwnerIds(db, 'post', [1])
    expect(rows).toHaveLength(1)
    expect(rows[0].like).toBe(5)
  })

  it('returns empty metrics for empty owner ids', async () => {
    const db = fakeDb()
    const rows = await metricsByOwnerIds(db, 'post', [])
    expect(rows).toHaveLength(0)
  })

  it('returns comment counts by owner ids', async () => {
    const db = fakeDb([{ ownerId: 1, count: 3 }])
    const rows = await commentCountsByOwnerIds(db, 'post', [1])
    expect(rows).toHaveLength(1)
    expect(rows[0].count).toBe(3)
  })

  it('returns empty comment counts for empty owner ids', async () => {
    const db = fakeDb()
    const rows = await commentCountsByOwnerIds(db, 'post', [])
    expect(rows).toHaveLength(0)
  })

  it('purges old like tokens', async () => {
    const db = fakeDb()
    await expect(purgeOldLikeTokens(db, new Date())).resolves.toBeUndefined()
  })

  it('checks whether an active like token exists', async () => {
    const db = fakeDb([{ id: 1 }])
    const exists = await existsActiveLikeToken(db, { type: 'post', ownerId: 1 }, 'token')
    expect(exists).toBe(true)
  })
})

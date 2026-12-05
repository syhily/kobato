import { sqliteOf } from '@kobato/db/sqlite/database'
import { countPageMetas, listPageMetas } from '@kobato/db/sqlite/operations/content/entity-list'
import { page as pageMetaTable } from '@kobato/db/sqlite/schema/page'
import { user } from '@kobato/db/sqlite/schema/user'
import { clearAllTables, getTestDb } from '@kobato/db/tests/utils/integration-db'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  clearAllTables(db)
})

async function seedPage(overrides: Partial<typeof pageMetaTable.$inferInsert> = {}) {
  const rows = await sqliteOf(db)
    .insert(pageMetaTable)
    .values({
      slug: overrides.slug ?? `page-${Math.random().toString(36).slice(2)}`,
      title: overrides.title ?? 'Test',
      ...overrides,
    })
    .returning()
  return rows[0]
}

async function seedAuthor() {
  const rows = await sqliteOf(db)
    .insert(user)
    .values({ name: 'Author', email: `a${Math.random().toString(36).slice(2)}@example.com`, password: 'x' })
    .returning()
  return rows[0]
}

describe('listPageMetas', () => {
  it('returns empty array when no pages', async () => {
    expect(await listPageMetas(db, {})).toHaveLength(0)
  })

  it('returns pages joined with authorName', async () => {
    const author = await seedAuthor()
    const p = await seedPage({ title: 'With Author', authorId: author.id })

    const rows = await listPageMetas(db, {})
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toBe(p.id)
    expect(rows[0].authorName).toBe('Author')
  })

  it('filters by deletedStatus=deleted', async () => {
    await seedPage({ title: 'A', deletedAt: new Date() })
    await seedPage({ title: 'B' })

    const rows = await listPageMetas(db, { deletedStatus: 'deleted' })
    expect(rows).toHaveLength(1)
    expect(rows[0].title).toBe('A')
  })

  it('filters by deletedStatus=normal', async () => {
    await seedPage({ title: 'A', deletedAt: new Date() })
    await seedPage({ title: 'B' })

    const rows = await listPageMetas(db, { deletedStatus: 'normal' })
    expect(rows).toHaveLength(1)
    expect(rows[0].title).toBe('B')
  })

  it('filters by published flag', async () => {
    await seedPage({ title: 'Published', published: true })
    await seedPage({ title: 'Unpublished', published: false })

    const rows = await listPageMetas(db, { published: false })
    expect(rows).toHaveLength(1)
    expect(rows[0].title).toBe('Unpublished')
  })

  it('filters by authorId', async () => {
    const a = await seedAuthor()
    await seedPage({ title: 'By A', authorId: a.id })
    await seedPage({ title: 'By Nobody' })

    const rows = await listPageMetas(db, { authorId: a.id })
    expect(rows).toHaveLength(1)
    expect(rows[0].title).toBe('By A')
  })

  it('filters by q on slug', async () => {
    await seedPage({ slug: 'about-me', title: 'About' })
    await seedPage({ slug: 'contact', title: 'Contact' })

    const rows = await listPageMetas(db, { q: 'about' })
    expect(rows).toHaveLength(1)
    expect(rows[0].slug).toBe('about-me')
  })

  it('applies limit and offset', async () => {
    await seedPage({ title: 'A' })
    await seedPage({ title: 'B' })
    await seedPage({ title: 'C' })

    const rows = await listPageMetas(db, { limit: 1, offset: 1 })
    expect(rows).toHaveLength(1)
  })
})

describe('countPageMetas', () => {
  it('counts rows', async () => {
    await seedPage({ title: 'A' })
    await seedPage({ title: 'B' })
    expect(await countPageMetas(db, {})).toBe(2)
  })

  it('respects filters', async () => {
    await seedPage({ title: 'A', published: true })
    await seedPage({ title: 'B', published: false })
    expect(await countPageMetas(db, { published: true })).toBe(1)
  })

  it('respects the deletedStatus filter', async () => {
    await seedPage({ title: 'A', deletedAt: new Date() })
    await seedPage({ title: 'B' })
    expect(await countPageMetas(db, { deletedStatus: 'deleted' })).toBe(1)
    expect(await countPageMetas(db, { deletedStatus: 'normal' })).toBe(1)
  })
})

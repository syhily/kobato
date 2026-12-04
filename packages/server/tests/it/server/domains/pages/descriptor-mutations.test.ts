import { sqliteOf } from '@kobato/db/sqlite/database'
import { page as pageMetaTable } from '@kobato/db/sqlite/schema/page'
import { pageMutations } from '@kobato/server/domains/pages/descriptor'
import { DomainError } from '@kobato/server/infra/http/errors'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

async function seedPage(overrides: Partial<typeof pageMetaTable.$inferInsert> = {}) {
  const rows = await sqliteOf(db)
    .insert(pageMetaTable)
    .values({
      slug: overrides.slug ?? `page-${Math.random().toString(36).slice(2)}`,
      title: overrides.title ?? 'Test',
      ...overrides,
    })
    .returning()
  return rows[0]!
}

beforeEach(async () => {
  await clearAllTables(db)
})

describe('pages/descriptor — pageMutations.create / pageMutations.update validation', () => {
  it('rejects slugs that contain illegal characters', async () => {
    await expect(pageMutations.create(db, { slug: 'About Me', title: 'x' }, null)).rejects.toBeInstanceOf(DomainError)
    expect(await sqliteOf(db).select().from(pageMetaTable)).toHaveLength(0)
  })

  it('rejects reserved slugs that would shadow public routes', async () => {
    for (const slug of ['posts', 'cats', 'tags', 'admin', 'api']) {
      await expect(pageMutations.create(db, { slug, title: 't' }, null)).rejects.toBeInstanceOf(DomainError)
    }
    expect(await sqliteOf(db).select().from(pageMetaTable)).toHaveLength(0)
  })

  it('pageMutations.update tolerates a same-slug edit (no collision check fires)', async () => {
    const meta = await seedPage({ slug: 'about', title: 'old' })

    const dto = await pageMutations.update(db, { id: meta.id, slug: 'about', title: 'new' })

    expect(dto.title).toBe('new')
    const row = await sqliteOf(db).select().from(pageMetaTable).where(eq(pageMetaTable.id, meta.id))
    expect(row[0]?.title).toBe('new')
    expect(row[0]?.slug).toBe('about')
  })

  it('pageMutations.create always inserts status=draft even when input says true', async () => {
    const dto = await pageMutations.create(db, { title: 'New Page', published: true }, null)

    expect(dto.published).toBe(false)
    const rows = await sqliteOf(db).select().from(pageMetaTable)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.published).toBe(false)
  })

  it('pageMutations.update never touches published even when input includes it', async () => {
    const meta = await seedPage({ slug: 'about', published: true })

    const dto = await pageMutations.update(db, {
      id: meta.id,
      slug: 'about',
      title: 'Updated',
      published: false,
    })

    expect(dto.title).toBe('Updated')
    expect(dto.published).toBe(true)
    const row = await sqliteOf(db).select().from(pageMetaTable).where(eq(pageMetaTable.id, meta.id))
    expect(row[0]?.published).toBe(true)
  })
})

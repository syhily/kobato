import { sqliteOf } from '@kobato/db/sqlite/database'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { page as pageMetaTable } from '@kobato/db/sqlite/schema/page'
import { getPageDetailForAdmin, listPagesForAdmin } from '@kobato/server/domains/pages/services/admin-query'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { emptyLexicalBody } from '@kobato/server/tests/utils/lexical'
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

async function seedRevision(ownerId: number, overrides: Partial<typeof contentTable.$inferInsert> = {}) {
  const rows = await sqliteOf(db)
    .insert(contentTable)
    .values({
      type: 'page',
      ownerId,
      revisionNo: overrides.revisionNo ?? 1,
      status: overrides.status ?? 'draft',
      body: emptyLexicalBody(),
      imageSources: [],
      headings: [],
      ...overrides,
    })
    .returning()
  return rows[0]!
}

beforeEach(async () => {
  await clearAllTables(db)
})

describe('pages/admin-query — listPagesForAdmin / getPageDetailForAdmin', () => {
  it('hasMore = true while another page exists, false when the offset+rows reaches total', async () => {
    const base = Date.now()
    for (let i = 1; i <= 5; i++) {
      await seedPage({ slug: `page-${i}`, updatedAt: new Date(base + i * 60_000) })
    }

    const more = await listPagesForAdmin(db, { offset: 0, limit: 2 })
    expect(more.total).toBe(5)
    expect(more.hasMore).toBe(true)
    expect(more.pages.map((p) => p.slug)).toEqual(['page-5', 'page-4'])

    const last = await listPagesForAdmin(db, { offset: 4, limit: 2 })
    expect(last.total).toBe(5)
    expect(last.hasMore).toBe(false)
    expect(last.pages.map((p) => p.slug)).toEqual(['page-1'])
  })

  it('getPageDetailForAdmin projects latest + published revisions independently', async () => {
    const published = await seedRevision(0, { revisionNo: 3, status: 'published' })
    const meta = await seedPage({ publishedRevisionId: published.id })
    const draft = await seedRevision(meta.id, { revisionNo: 4, status: 'draft' })
    await sqliteOf(db).update(contentTable).set({ ownerId: meta.id }).where(eq(contentTable.id, published.id))

    const detail = await getPageDetailForAdmin(db, meta.id)
    expect(detail.page.id).toBe(String(meta.id))
    expect(detail.latestRevision?.revisionNo).toBe(4)
    expect(detail.latestRevision?.status).toBe('draft')
    expect(detail.latestRevision?.id).toBe(String(draft.id))
    expect(detail.publishedRevision?.revisionNo).toBe(3)
    expect(detail.publishedRevision?.status).toBe('published')
  })
})

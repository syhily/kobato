import { page as pageMetaTable } from '@kobato/db/sqlite/schema/page'
import { saveEntityMeta } from '@kobato/server/domains/publishing/mutations'
import { DomainError } from '@kobato/server/infra/http/errors'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

async function seedPage(overrides: Partial<typeof pageMetaTable.$inferInsert> = {}) {
  const rows = await db
    .insert(pageMetaTable)
    .values({
      slug: overrides.slug ?? `page-${Math.random().toString(36).slice(2)}`,
      title: overrides.title ?? 'Test',
      ...overrides,
    })
    .returning()
  return rows[0]
}

beforeEach(async () => {
  await clearAllTables(db)
})

describe('pages/descriptor — createPageMeta / updatePageMeta validation', () => {
  it('rejects slugs that contain illegal characters', async () => {
    await expect(
      saveEntityMeta({
        kind: 'page',
        db: db,
        input: { slug: 'About Me', title: 'x' },
        actor: { id: 1, role: 'admin' },
        settings: getBlogSettingsBundleSync(),
      }),
    ).rejects.toBeInstanceOf(DomainError)
    expect(await db.select().from(pageMetaTable)).toHaveLength(0)
  })

  it('rejects reserved slugs that would shadow public routes', async () => {
    for (const slug of ['posts', 'cats', 'tags', 'admin', 'api']) {
      await expect(
        saveEntityMeta({
          kind: 'page',
          db: db,
          input: { slug, title: 't' },
          actor: { id: 1, role: 'admin' },
          settings: getBlogSettingsBundleSync(),
        }),
      ).rejects.toBeInstanceOf(DomainError)
    }
    expect(await db.select().from(pageMetaTable)).toHaveLength(0)
  })

  it('updatePageMeta tolerates a same-slug edit (no collision check fires)', async () => {
    const meta = await seedPage({ slug: 'about', title: 'old' })

    const dto = await saveEntityMeta({
      kind: 'page',
      db: db,
      input: { id: meta.id, slug: 'about', title: 'new' },
      id: { id: meta.id, slug: 'about', title: 'new' }.id,
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })

    expect(dto.title).toBe('new')
    const row = await db.select().from(pageMetaTable).where(eq(pageMetaTable.id, meta.id))
    expect(row[0]?.title).toBe('new')
    expect(row[0]?.slug).toBe('about')
  })

  it('createPageMeta always inserts status=draft even when input says true', async () => {
    const dto = await saveEntityMeta({
      kind: 'page',
      db: db,
      input: { title: 'New Page', published: true },
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })

    expect(dto.published).toBe(false)
    const rows = await db.select().from(pageMetaTable)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.published).toBe(false)
  })

  it('updatePageMeta never touches published even when input includes it', async () => {
    const meta = await seedPage({ slug: 'about', published: true })

    const dto = await saveEntityMeta({
      kind: 'page',
      db: db,
      input: {
        id: meta.id,
        slug: 'about',
        title: 'Updated',
        published: false,
      },
      id: {
        id: meta.id,
        slug: 'about',
        title: 'Updated',
        published: false,
      }.id,
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })

    expect(dto.title).toBe('Updated')
    expect(dto.published).toBe(true)
    const row = await db.select().from(pageMetaTable).where(eq(pageMetaTable.id, meta.id))
    expect(row[0]?.published).toBe(true)
  })
})

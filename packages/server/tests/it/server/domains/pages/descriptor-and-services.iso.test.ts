import { sqliteOf } from '@kobato/db/sqlite/database'
import { content } from '@kobato/db/sqlite/schema/content'
import { page as pageMetaTable } from '@kobato/db/sqlite/schema/page'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { emptyLexicalBody, stubMusicResolver } from '@kobato/server/tests/utils/lexical'
import { adminUser } from '@kobato/server/tests/utils/session'
import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const { setBlogSettingsBundleForTests } = await import('@kobato/server/tests/utils/blog-settings')
const { TEST_BLOG_SETTINGS_BUNDLE } = await import('@kobato/api/tests/utils/blog-settings')

const { pageDescriptor, pageLifecycleAdapter, pageMutations } = await import('@kobato/server/domains/pages/descriptor')
const publicQuery = await import('@kobato/server/domains/pages/services/public-query')
const adminQuery = await import('@kobato/server/domains/pages/services/admin-query')
const { rethrowSlugConflict } = await import('@kobato/server/domains/content/slug-conflict')
const lifecycle = await import('@kobato/server/domains/content/lifecycle')

const invalidateContentMock = vi.spyOn(await import('@kobato/server/domains/content/invalidate'), 'invalidateContent')

const db = getTestDb()

beforeEach(async () => {
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  await clearAllTables(db)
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

async function seedRevision(ownerId: number, status: 'draft' | 'published' = 'published', body?: unknown) {
  const rows = await sqliteOf(db)
    .insert(content)
    .values({
      type: 'page',
      ownerId,
      revisionNo: 1,
      status,
      body: body ?? emptyLexicalBody(),
      imageSources: [],
      headings: [],
    })
    .returning()
  return rows[0]
}

describe('pages/descriptor — repos.findMetaById / repos.findMetaBySlug', () => {
  it('returns null for unknown id', async () => {
    expect(pageDescriptor.repos.findMetaById(db, 9999)).toBeNull()
  })

  it('returns null for unknown slug', async () => {
    expect(pageDescriptor.repos.findMetaBySlug(db, 'nope')).toBeNull()
  })

  it('returns row by id', async () => {
    const p = await seedPage({ title: 'Hi' })
    const r = pageDescriptor.repos.findMetaById(db, p.id)
    expect(r?.title).toBe('Hi')
  })

  it('returns row by slug', async () => {
    const p = await seedPage({ slug: 'find-me', title: 'Hi' })
    const r = pageDescriptor.repos.findMetaBySlug(db, 'find-me')
    expect(r?.id).toBe(p.id)
  })

  it('findMetaBySlugForUpdate resolves the row by slug', async () => {
    const p = await seedPage({ slug: 'lock-me', title: 'Hi' })
    const r = pageDescriptor.repos.findMetaBySlugForUpdate(db, 'lock-me')
    expect(r?.id).toBe(p.id)
  })
})

describe('pages/services/public-query — findPublicPageMetaBySlug', () => {
  it('returns null for soft-deleted', async () => {
    await seedPage({ slug: 'gone', deletedAt: new Date() })
    expect(publicQuery.findPublicPageMetaBySlug(db, 'gone')).toBeNull()
  })

  it('returns the row when not deleted', async () => {
    await seedPage({ slug: 'live' })
    expect(publicQuery.findPublicPageMetaBySlug(db, 'live')).not.toBeNull()
  })
})

describe('pages/services/public-query — listSitemapPages', () => {
  it('returns published, non-deleted pages with revision', async () => {
    const rev = await seedRevision(0)
    await seedPage({ slug: 'live', published: true, publishedRevisionId: rev.id })
    await seedPage({ slug: 'no-rev', published: true, publishedRevisionId: null })
    await seedPage({ slug: 'unpub', published: false, publishedRevisionId: rev.id })
    await seedPage({ slug: 'deleted', published: true, publishedRevisionId: rev.id, deletedAt: new Date() })

    const rows = await publicQuery.listSitemapPages(db)
    expect(rows.map((r) => r.slug)).toEqual(['live'])
  })

  it('filters out future-dated pages', async () => {
    const rev = await seedRevision(0)
    const future = new Date()
    future.setHours(future.getHours() + 24)
    await seedPage({ slug: 'future', published: true, publishedRevisionId: rev.id, publishedAt: future })

    expect(await publicQuery.listSitemapPages(db)).toHaveLength(0)
  })
})

describe('pages/descriptor — repos.insertMeta / updateMetaById / softDeleteMeta / restoreMeta', () => {
  it('inserts a new row', async () => {
    const r = pageDescriptor.repos.insertMeta(db, { slug: 'new', title: 'New' })
    expect(r.id).toBeDefined()
    expect(r.title).toBe('New')
  })

  it('updates by id', async () => {
    const p = await seedPage({ title: 'Old' })
    const r = pageDescriptor.repos.updateMetaById(db, p.id, { title: 'New' })
    expect(r?.title).toBe('New')
  })

  it('soft-deletes a row', async () => {
    const p = await seedPage()
    expect(pageDescriptor.repos.softDeleteMeta(db, p.id)).toBe(true)
    const after = pageDescriptor.repos.findMetaById(db, p.id)
    expect(after?.deletedAt).not.toBeNull()
  })

  it('soft-delete is idempotent (returns false on second call)', async () => {
    const p = await seedPage()
    expect(pageDescriptor.repos.softDeleteMeta(db, p.id)).toBe(true)
    expect(pageDescriptor.repos.softDeleteMeta(db, p.id)).toBe(false)
  })

  it('restores a soft-deleted row', async () => {
    const p = await seedPage({ deletedAt: new Date() })
    expect(pageDescriptor.repos.restoreMeta(db, p.id)).toBe(true)
    const after = pageDescriptor.repos.findMetaById(db, p.id)
    expect(after?.deletedAt).toBeNull()
  })
})

describe('pages/descriptor — pageMutations.create', () => {
  it('creates a page with derived slug', async () => {
    const dto = await pageMutations.create(db, { title: 'Hello World' }, null)
    expect(dto.title).toBe('Hello World')
    expect(dto.slug).not.toBe('')
    expect(dto.published).toBe(false)
  })

  it('rejects duplicate slug with CONFLICT', async () => {
    await pageMutations.create(db, { slug: 'dup', title: 'First' }, null)
    await expect(pageMutations.create(db, { slug: 'dup', title: 'Second' }, null)).rejects.toMatchObject({
      code: 'CONFLICT',
      descriptor: { messageKey: 'content.error.slugTakenByEntity', params: { slug: 'dup', entity: 'page' } },
    })
  })

  it('maps a raw page_slug_key violation to CONFLICT', async () => {
    await seedPage({ slug: 'raced', title: 'Existing' })
    let raced: unknown
    try {
      sqliteOf(db).insert(pageMetaTable).values({ slug: 'raced', title: 'Race' }).run()
    } catch (error) {
      raced = error
    }
    expect(raced).toBeDefined()
    expect(() => rethrowSlugConflict(raced, 'page', 'raced')).toThrow(expect.objectContaining({ code: 'CONFLICT' }))
  })
})

describe('pages/descriptor — pageMutations.update', () => {
  it('throws NOT_FOUND when page missing', async () => {
    await expect(pageMutations.update(db, { id: 9999, title: 'X' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      descriptor: { messageKey: 'content.error.entityNotFound', params: { entity: 'page' } },
    })
  })

  it('updates title and slug', async () => {
    const p = await seedPage({ slug: 'old-slug', title: 'Old' })
    const dto = await pageMutations.update(db, { id: p.id, slug: 'new-slug', title: 'New' })
    expect(dto.title).toBe('New')
    expect(dto.slug).toBe('new-slug')
  })

  it('throws CONFLICT when renaming to an existing slug', async () => {
    await seedPage({ slug: 'taken', title: 'Taken' })
    const p = await seedPage({ slug: 'orig', title: 'Orig' })
    await expect(pageMutations.update(db, { id: p.id, slug: 'taken', title: 'Orig' })).rejects.toMatchObject({
      code: 'CONFLICT',
      descriptor: { messageKey: 'content.error.slugTakenByEntity', params: { slug: 'taken', entity: 'page' } },
    })
  })

  it('maps a raw page_slug_key violation to CONFLICT', async () => {
    await seedPage({ slug: 'raced-taken', title: 'Existing' })
    let raced: unknown
    try {
      sqliteOf(db).insert(pageMetaTable).values({ slug: 'raced-taken', title: 'Race' }).run()
    } catch (error) {
      raced = error
    }
    expect(raced).toBeDefined()
    expect(() => rethrowSlugConflict(raced, 'page', 'raced-taken')).toThrow(
      expect.objectContaining({ code: 'CONFLICT' }),
    )
  })
})

describe('pages/descriptor — pageMutations.remove / pageMutations.restore', () => {
  it('deletes and restores a page', async () => {
    const dto = await pageMutations.create(db, { title: 'ToDelete' }, null)
    const r1 = await pageMutations.remove(db, Number(dto.id))
    expect(r1.deleted).toBe(true)

    const r2 = await pageMutations.restore(db, Number(dto.id))
    expect(r2.restored).toBe(true)
  })

  it('remove is idempotent', async () => {
    const p = await seedPage()
    await pageMutations.remove(db, p.id)
    const r = await pageMutations.remove(db, p.id)
    expect(r.deleted).toBe(false)
  })
})

describe('pages/descriptor — pageMutations.unpublish', () => {
  it('throws NOT_FOUND when missing', async () => {
    await expect(pageMutations.unpublish(db, 9999)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      descriptor: { messageKey: 'content.error.entityNotFound', params: { entity: 'page' } },
    })
  })

  it('flips published to false and reports unpublished', async () => {
    const p = await seedPage({ published: true })
    const result = await pageMutations.unpublish(db, p.id)
    expect(result.unpublished).toBe(true)
    expect(result.dto.published).toBe(false)
  })

  it('is a no-op on an already-draft page: no write, no invalidation, same draft DTO', async () => {
    const stamp = new Date('2026-01-15T08:00:00.000Z')
    const p = await seedPage({ published: false, updatedAt: stamp })
    invalidateContentMock.mockClear()

    const result = await pageMutations.unpublish(db, p.id)

    expect(result.unpublished).toBe(false)
    const after = pageDescriptor.repos.findMetaById(db, p.id)
    expect(after?.published).toBe(false)
    expect(after?.updatedAt.getTime()).toBe(stamp.getTime())
    expect(invalidateContentMock).not.toHaveBeenCalled()
    expect(result.dto).toEqual(pageDescriptor.adminDto.project(after!))
  })
})

describe('pages/services/admin-query — listPagesForAdmin', () => {
  it('returns empty when no pages', async () => {
    const r = await adminQuery.listPagesForAdmin(db, {})
    expect(r.pages).toHaveLength(0)
    expect(r.total).toBe(0)
  })

  it('returns pages and total', async () => {
    await seedPage({ title: 'A' })
    await seedPage({ title: 'B' })
    const r = await adminQuery.listPagesForAdmin(db, { limit: 1 })
    expect(r.pages).toHaveLength(1)
    expect(r.total).toBe(2)
    expect(r.hasMore).toBe(true)
  })
})

describe('pages/services/admin-query — getPageDetailForAdmin', () => {
  it('throws NOT_FOUND for unknown id', async () => {
    await expect(adminQuery.getPageDetailForAdmin(db, 9999)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('returns page with null revisions when none exist', async () => {
    const p = await seedPage()
    const r = await adminQuery.getPageDetailForAdmin(db, p.id)
    expect(r.latestRevision).toBeNull()
    expect(r.publishedRevision).toBeNull()
  })

  it('returns page with revisions when they exist', async () => {
    const p = await seedPage({ publishedRevisionId: null })
    const rev = await seedRevision(p.id, 'draft')
    await sqliteOf(db).update(pageMetaTable).set({ publishedRevisionId: rev.id }).where(eq(pageMetaTable.id, p.id))

    const r = await adminQuery.getPageDetailForAdmin(db, p.id)
    expect(r.publishedRevision).not.toBeNull()
  })
})

describe('pages/services/admin-query — listRevisionsForAdmin', () => {
  it('throws NOT_FOUND for unknown page', async () => {
    await expect(adminQuery.pageAdminQuery.listRevisionsForAdmin(db, 9999)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('returns revisions for a known page', async () => {
    const p = await seedPage()
    await seedRevision(p.id)
    const rows = await adminQuery.pageAdminQuery.listRevisionsForAdmin(db, p.id)
    expect(rows).toHaveLength(1)
  })
})

describe('content/lifecycle (page adapter) — loadDraftPreviewBySlug', () => {
  it('returns null when the page does not exist', async () => {
    expect(await lifecycle.loadDraftPreviewBySlug(db, pageLifecycleAdapter, 'nope', adminUser())).toBeNull()
  })

  it('returns the page with hasNewerDraft=false when only a published revision exists', async () => {
    const rev = await seedRevision(0, 'published')
    await seedPage({ slug: 'pub', published: true, publishedRevisionId: rev.id })
    const r = await lifecycle.loadDraftPreviewBySlug(db, pageLifecycleAdapter, 'pub', adminUser())
    expect(r).not.toBeNull()
    expect(r!.hasNewerDraft).toBe(false)
  })

  it('returns the page with hasNewerDraft=true when a draft revision exists', async () => {
    const p = await seedPage({ slug: 'drafty' })
    await seedRevision(p.id, 'draft')
    const r = await lifecycle.loadDraftPreviewBySlug(db, pageLifecycleAdapter, 'drafty', adminUser())
    expect(r).not.toBeNull()
    expect(r!.hasNewerDraft).toBe(true)
  })
})

describe('content/lifecycle (page adapter) — save result projection', () => {
  it('projects a saved repo result into the wire DTO shape', async () => {
    const p = await seedPage()
    const result = await lifecycle.saveBody(
      db,
      pageLifecycleAdapter,
      { entityId: p.id, body: emptyLexicalBody(), authorId: null, resolveMusicEmbeds: stubMusicResolver() },
      'draft',
    )
    expect(result.status).toBe('saved')
    if (result.status === 'saved') {
      expect(result.revision.status).toBe('draft')
      expect(result.revision.clientRevisionToken).not.toBe('')
    }
  })
})

afterAll(() => undefined)

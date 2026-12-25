import {
  findEntityMetaById,
  findPublicEntityMetaBySlug,
  listSitemapEntityRows,
} from '@kobato/db/sqlite/operations/content/entity-meta'
import { content } from '@kobato/db/sqlite/schema/content'
import { page as pageMetaTable } from '@kobato/db/sqlite/schema/page'
import {
  getEntityDetailForAdmin,
  listEntitiesForAdmin,
  listEntityRevisionsForAdmin,
} from '@kobato/server/domains/publishing/admin-query'
import { revisionLifecycleForPolicy } from '@kobato/server/domains/publishing/lifecycle'
import {
  deleteEntityMeta,
  restoreEntityMeta,
  saveEntityMeta,
  unpublishEntityMeta,
} from '@kobato/server/domains/publishing/mutations'
import { entityMetaPolicy } from '@kobato/server/domains/publishing/policy'
import { toAdminPageDto } from '@kobato/server/domains/publishing/projection'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { emptyLexicalBody, stubMusicResolver } from '@kobato/server/tests/utils/lexical'
import { adminActor } from '@kobato/server/tests/utils/session'
import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

const ADMIN_ACTOR = adminActor()

const { setBlogSettingsBundleForTests } = await import('@kobato/server/tests/utils/blog-settings')
const { TEST_BLOG_SETTINGS_BUNDLE } = await import('@kobato/api/tests/utils/blog-settings')

const { rethrowSlugConflict } = await import('@kobato/server/domains/publishing/lifecycle')
const lifecycle = await import('@kobato/server/domains/publishing/lifecycle')

import { get as cacheGet, set as cacheSet } from '@kobato/server/infra/cache/registry'
import z from 'zod'

const pageSitemapProbe = { settingsRevision: 'page-unpublish-probe' }
const probeStringSchema = z.string().trim()

const db = getTestDb()

beforeEach(async () => {
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  await clearAllTables(db)
})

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

async function seedRevision(ownerId: number, status: 'draft' | 'published' = 'published', body?: unknown) {
  const rows = await db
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

describe('pages/services/public-query — findPublicPageMetaBySlug', () => {
  it('returns null for soft-deleted', async () => {
    await seedPage({ slug: 'gone', deletedAt: new Date() })
    expect(findPublicEntityMetaBySlug(db, 'page', 'gone')).toBeNull()
  })

  it('returns the row when not deleted', async () => {
    await seedPage({ slug: 'live' })
    expect(findPublicEntityMetaBySlug(db, 'page', 'live')).not.toBeNull()
  })
})

describe('pages/services/public-query — listSitemapEntityRows', () => {
  it('returns published, non-deleted pages with revision', async () => {
    const rev = await seedRevision(0)
    await seedPage({ slug: 'live', published: true, publishedRevisionId: rev.id })
    await seedPage({ slug: 'no-rev', published: true, publishedRevisionId: null })
    await seedPage({ slug: 'unpub', published: false, publishedRevisionId: rev.id })
    await seedPage({ slug: 'deleted', published: true, publishedRevisionId: rev.id, deletedAt: new Date() })

    const rows = await listSitemapEntityRows(db, 'page')
    expect(rows.map((r) => r.slug)).toEqual(['live'])
  })

  it('filters out future-dated pages', async () => {
    const rev = await seedRevision(0)
    const future = new Date()
    future.setHours(future.getHours() + 24)
    await seedPage({ slug: 'future', published: true, publishedRevisionId: rev.id, publishedAt: future })

    expect(await listSitemapEntityRows(db, 'page')).toHaveLength(0)
  })
})

describe('pages/descriptor — createPageMeta', () => {
  it('creates a page with derived slug', async () => {
    const dto = await saveEntityMeta({
      kind: 'page',
      db: db,
      input: { title: 'Hello World' },
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })
    expect(dto.title).toBe('Hello World')
    expect(dto.slug).not.toBe('')
    expect(dto.published).toBe(false)
  })

  it('rejects duplicate slug with CONFLICT', async () => {
    await saveEntityMeta({
      kind: 'page',
      db: db,
      input: { slug: 'dup', title: 'First' },
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })
    await expect(
      saveEntityMeta({
        kind: 'page',
        db: db,
        input: { slug: 'dup', title: 'Second' },
        actor: { id: 1, role: 'admin' },
        settings: getBlogSettingsBundleSync(),
      }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      descriptor: { messageKey: 'content.error.slugTakenByEntity', params: { slug: 'dup', entity: 'page' } },
    })
  })

  it('maps a raw page_slug_key violation to CONFLICT', async () => {
    await seedPage({ slug: 'raced', title: 'Existing' })
    let raced: unknown
    try {
      db.insert(pageMetaTable).values({ slug: 'raced', title: 'Race' }).run()
    } catch (error) {
      raced = error
    }
    expect(raced).toBeDefined()
    expect(() => rethrowSlugConflict(raced, 'page', 'raced')).toThrow(expect.objectContaining({ code: 'CONFLICT' }))
  })
})

describe('pages/descriptor — updatePageMeta', () => {
  it('throws NOT_FOUND when page missing', async () => {
    await expect(
      saveEntityMeta({
        kind: 'page',
        db: db,
        input: { id: 9999, title: 'X' },
        id: { id: 9999, title: 'X' }.id,
        actor: { id: 1, role: 'admin' },
        settings: getBlogSettingsBundleSync(),
      }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      descriptor: { messageKey: 'content.error.entityNotFound', params: { entity: 'page' } },
    })
  })

  it('updates title and slug', async () => {
    const p = await seedPage({ slug: 'old-slug', title: 'Old' })
    const dto = await saveEntityMeta({
      kind: 'page',
      db: db,
      input: { id: p.id, slug: 'new-slug', title: 'New' },
      id: { id: p.id, slug: 'new-slug', title: 'New' }.id,
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })
    expect(dto.title).toBe('New')
    expect(dto.slug).toBe('new-slug')
  })

  it('throws CONFLICT when renaming to an existing slug', async () => {
    await seedPage({ slug: 'taken', title: 'Taken' })
    const p = await seedPage({ slug: 'orig', title: 'Orig' })
    await expect(
      saveEntityMeta({
        kind: 'page',
        db: db,
        input: { id: p.id, slug: 'taken', title: 'Orig' },
        id: { id: p.id, slug: 'taken', title: 'Orig' }.id,
        actor: { id: 1, role: 'admin' },
        settings: getBlogSettingsBundleSync(),
      }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      descriptor: { messageKey: 'content.error.slugTakenByEntity', params: { slug: 'taken', entity: 'page' } },
    })
  })

  it('maps a raw page_slug_key violation to CONFLICT', async () => {
    await seedPage({ slug: 'raced-taken', title: 'Existing' })
    let raced: unknown
    try {
      db.insert(pageMetaTable).values({ slug: 'raced-taken', title: 'Race' }).run()
    } catch (error) {
      raced = error
    }
    expect(raced).toBeDefined()
    expect(() => rethrowSlugConflict(raced, 'page', 'raced-taken')).toThrow(
      expect.objectContaining({ code: 'CONFLICT' }),
    )
  })
})

describe('pages/descriptor — deletePageMeta / restorePageMeta', () => {
  it('deletes and restores a page', async () => {
    const dto = await saveEntityMeta({
      kind: 'page',
      db: db,
      input: { title: 'ToDelete' },
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })
    const r1 = await deleteEntityMeta({
      kind: 'page',
      id: Number(dto.id),
      db: db,
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })
    expect(r1.deleted).toBe(true)

    const r2 = await restoreEntityMeta({
      kind: 'page',
      id: Number(dto.id),
      db: db,
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })
    expect(r2.restored).toBe(true)
  })

  it('remove is idempotent', async () => {
    const p = await seedPage()
    await deleteEntityMeta({
      kind: 'page',
      id: p.id,
      db: db,
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })
    const r = await deleteEntityMeta({
      kind: 'page',
      id: p.id,
      db: db,
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })
    expect(r.deleted).toBe(false)
  })
})

describe('pages/descriptor — unpublishPageMeta', () => {
  it('throws NOT_FOUND when missing', async () => {
    await expect(
      unpublishEntityMeta({
        kind: 'page',
        id: 9999,
        db: db,
        actor: { id: 1, role: 'admin' },
        settings: getBlogSettingsBundleSync(),
      }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      descriptor: { messageKey: 'content.error.entityNotFound', params: { entity: 'page' } },
    })
  })

  it('flips published to false and reports unpublished', async () => {
    const p = await seedPage({ published: true })
    const result = await unpublishEntityMeta({
      kind: 'page',
      id: p.id,
      db: db,
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })
    expect(result.unpublished).toBe(true)
    expect(result.dto.published).toBe(false)
  })

  it('is a no-op on an already-draft page: no write, no invalidation, same draft DTO', async () => {
    const stamp = new Date('2026-01-15T08:00:00.000Z')
    const p = await seedPage({ published: false, updatedAt: stamp })
    await cacheSet('sitemap', pageSitemapProbe, 'page-sitemap-sentinel')

    const result = await unpublishEntityMeta({
      kind: 'page',
      id: p.id,
      db: db,
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })

    expect(result.unpublished).toBe(false)
    const after = findEntityMetaById(db, 'page', p.id)
    expect(after?.published).toBe(false)
    expect(after?.updatedAt.getTime()).toBe(stamp.getTime())
    expect(await cacheGet('sitemap', pageSitemapProbe, probeStringSchema)).toBe('page-sitemap-sentinel')
    expect(result.dto).toEqual(toAdminPageDto(after!))
  })
})

describe('pages/services/admin-query — listPagesForAdmin', () => {
  it('returns empty when no pages', async () => {
    const r = await listEntitiesForAdmin(db, 'page', {}, ADMIN_ACTOR)
    expect(r.pages).toHaveLength(0)
    expect(r.total).toBe(0)
  })

  it('returns pages and total', async () => {
    await seedPage({ title: 'A' })
    await seedPage({ title: 'B' })
    const r = await listEntitiesForAdmin(db, 'page', { limit: 1 }, ADMIN_ACTOR)
    expect(r.pages).toHaveLength(1)
    expect(r.total).toBe(2)
    expect(r.hasMore).toBe(true)
  })
})

describe('pages/services/admin-query — getPageDetailForAdmin', () => {
  it('throws NOT_FOUND for unknown id', async () => {
    await expect(getEntityDetailForAdmin(db, 'page', 9999, ADMIN_ACTOR)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('returns page with null revisions when none exist', async () => {
    const p = await seedPage()
    const r = await getEntityDetailForAdmin(db, 'page', p.id, ADMIN_ACTOR)
    expect(r.latestRevision).toBeNull()
    expect(r.publishedRevision).toBeNull()
  })

  it('returns page with revisions when they exist', async () => {
    const p = await seedPage({ publishedRevisionId: null })
    const rev = await seedRevision(p.id, 'draft')
    await db.update(pageMetaTable).set({ publishedRevisionId: rev.id }).where(eq(pageMetaTable.id, p.id))

    const r = await getEntityDetailForAdmin(db, 'page', p.id, ADMIN_ACTOR)
    expect(r.publishedRevision).not.toBeNull()
  })
})

describe('pages/services/admin-query — listRevisionsForAdmin', () => {
  it('throws NOT_FOUND for unknown page', async () => {
    await expect(listEntityRevisionsForAdmin(db, 'page', 9999, ADMIN_ACTOR)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })

  it('returns revisions for a known page', async () => {
    const p = await seedPage()
    await seedRevision(p.id)
    const rows = await listEntityRevisionsForAdmin(db, 'page', p.id, ADMIN_ACTOR)
    expect(rows).toHaveLength(1)
  })
})

describe('content/lifecycle (page adapter) — loadDraftPreviewBySlug', () => {
  it('returns null when the page does not exist', async () => {
    expect(
      await lifecycle.loadDraftPreviewBySlug(
        db,
        revisionLifecycleForPolicy(entityMetaPolicy('page')),
        'nope',
        ADMIN_ACTOR,
      ),
    ).toBeNull()
  })

  it('returns the page with hasNewerDraft=false when only a published revision exists', async () => {
    const rev = await seedRevision(0, 'published')
    await seedPage({ slug: 'pub', published: true, publishedRevisionId: rev.id })
    const r = await lifecycle.loadDraftPreviewBySlug(
      db,
      revisionLifecycleForPolicy(entityMetaPolicy('page')),
      'pub',
      ADMIN_ACTOR,
    )
    expect(r).not.toBeNull()
    expect(r!.hasNewerDraft).toBe(false)
  })

  it('returns the page with hasNewerDraft=true when a draft revision exists', async () => {
    const p = await seedPage({ slug: 'drafty' })
    await seedRevision(p.id, 'draft')
    const r = await lifecycle.loadDraftPreviewBySlug(
      db,
      revisionLifecycleForPolicy(entityMetaPolicy('page')),
      'drafty',
      ADMIN_ACTOR,
    )
    expect(r).not.toBeNull()
    expect(r!.hasNewerDraft).toBe(true)
  })
})

describe('content/lifecycle (page adapter) — save result projection', () => {
  it('projects a saved repo result into the wire DTO shape', async () => {
    const p = await seedPage()
    const result = await lifecycle.saveBody(
      db,
      revisionLifecycleForPolicy(entityMetaPolicy('page')),
      {
        settings: getBlogSettingsBundleSync(),
        entityId: p.id,
        body: emptyLexicalBody(),
        authorId: null,
        resolveMusicEmbeds: stubMusicResolver(),
      },
      'draft',
      ADMIN_ACTOR,
    )
    expect(result.status).toBe('saved')
    if (result.status === 'saved') {
      expect(result.revision.status).toBe('draft')
      expect(result.revision.clientRevisionToken).not.toBe('')
    }
  })
})

afterAll(() => undefined)

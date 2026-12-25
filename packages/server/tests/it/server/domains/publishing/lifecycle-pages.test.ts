import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { page as pageMetaTable } from '@kobato/db/sqlite/schema/page'
import { revisionLifecycleForPolicy, saveBody } from '@kobato/server/domains/publishing/lifecycle'
import { entityMetaPolicy } from '@kobato/server/domains/publishing/policy'
import { capturedLogs, clearCapturedLogs } from '@kobato/server/infra/logger'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import {
  emptyLexicalBody,
  lexicalBodyWith,
  lexicalHeading,
  lexicalImage,
  stubMusicResolver,
} from '@kobato/server/tests/utils/lexical'
import { adminActor } from '@kobato/server/tests/utils/session'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import '@kobato/server/render/warmup/content-cache'
const pageRevisionLifecycle = revisionLifecycleForPolicy(entityMetaPolicy('page'))

const ADMIN_ACTOR = adminActor()

function auditInfos() {
  return capturedLogs().filter((entry) => entry.scope === 'audit.cms.pages' && entry.level === 'info')
}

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

async function seedRevision(ownerId: number, overrides: Partial<typeof contentTable.$inferInsert> = {}) {
  const rows = await db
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
  return rows[0]
}

async function contentRows(ownerId: number) {
  return db.select().from(contentTable).where(eq(contentTable.ownerId, ownerId))
}

const VALID_BODY = lexicalBodyWith([lexicalHeading('h2', 'Hello world')])
const NO_MUSIC = stubMusicResolver()

beforeEach(async () => {
  await clearAllTables(db)
  clearCapturedLogs()
})

describe('pages lifecycle — saveBody draft / publish body validation', () => {
  it('rejects a malformed body (zod issues become DomainError 400) and writes no revision', async () => {
    const meta = await seedPage()

    await expect(
      saveBody(
        db,
        pageRevisionLifecycle,
        {
          settings: getBlogSettingsBundleSync(),
          entityId: meta.id,
          body: lexicalBodyWith([{ type: 'nope', version: 1, children: [], direction: 'ltr', format: '', indent: 0 }]),
          authorId: null,
          resolveMusicEmbeds: NO_MUSIC,
        },
        'draft',
        ADMIN_ACTOR,
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
    expect(await contentRows(meta.id)).toHaveLength(0)
  })

  it('rejects when the page row is missing without touching the revisions table', async () => {
    await expect(
      saveBody(
        db,
        pageRevisionLifecycle,
        {
          settings: getBlogSettingsBundleSync(),
          entityId: 999,
          body: VALID_BODY,
          authorId: null,
          resolveMusicEmbeds: NO_MUSIC,
        },
        'draft',
        ADMIN_ACTOR,
      ),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    expect(await db.select().from(contentTable)).toHaveLength(0)
  })

  it('persists the body with derived imageSources and headings on the revision row', async () => {
    const meta = await seedPage()

    const body = lexicalBodyWith([
      lexicalHeading('h2', 'Hello'),
      lexicalImage({ src: 'https://cdn/example.jpg', storagePath: 'images/2026/05/foo.jpg' }),
    ])
    const result = await saveBody(
      db,
      pageRevisionLifecycle,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body,
        authorId: 42,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'draft',
      ADMIN_ACTOR,
    )
    expect(result.status).toBe('saved')

    const rows = await contentRows(meta.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.imageSources).toEqual(['images/2026/05/foo.jpg'])
    expect(rows[0]?.headings).toEqual([{ depth: 2, text: 'Hello', slug: 'hello' }])
    expect(rows[0]?.authorId).toBe(42)
  })

  it('translates a repository "conflict" into the wire shape with the latest revision DTO', async () => {
    const meta = await seedPage()
    const latest = await seedRevision(meta.id, {
      revisionNo: 5,
      status: 'draft',
      clientRevisionToken: '11111111-2222-3333-4444-555555555555',
    })

    const result = await saveBody(
      db,
      pageRevisionLifecycle,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        resolveMusicEmbeds: NO_MUSIC,
        authorId: null,
        expectedClientRevisionToken: 'stale-token',
      },
      'draft',
      ADMIN_ACTOR,
    )
    expect(result.status).toBe('conflict')
    if (result.status === 'conflict') {
      expect(result.latest.id).toBe(String(latest.id))
      expect(result.latest.revisionNo).toBe(5)
      expect(result.expectedToken).toBe(latest.clientRevisionToken)
    }
    const rows = await contentRows(meta.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.clientRevisionToken).toBe('11111111-2222-3333-4444-555555555555')
  })

  it('publish projects the saved revision back as a "saved" wire DTO and flips the meta row', async () => {
    const meta = await seedPage({ published: false, publishedRevisionId: null })

    const result = await saveBody(
      db,
      pageRevisionLifecycle,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        authorId: 5,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'publish',
      ADMIN_ACTOR,
    )
    expect(result.status).toBe('saved')
    if (result.status === 'saved') {
      expect(result.revision.status).toBe('published')
      expect(result.revision.revisionNo).toBe(1)
    }

    const row = await db.select().from(pageMetaTable).where(eq(pageMetaTable.id, meta.id))
    expect(row[0]?.published).toBe(true)
    expect(row[0]?.publishedRevisionId).not.toBeNull()
    expect(row[0]?.firstPublishedAt).not.toBeNull()
  })
})

describe('pages lifecycle — saveBody CAS + force', () => {
  it('saveBody with a matching expectation token saves instead of conflicting', async () => {
    const meta = await seedPage()
    const latest = await seedRevision(meta.id, {
      revisionNo: 3,
      status: 'draft',
      clientRevisionToken: 'expected-token-abc',
    })

    const result = await saveBody(
      db,
      pageRevisionLifecycle,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        resolveMusicEmbeds: NO_MUSIC,
        authorId: null,
        expectedClientRevisionToken: 'expected-token-abc',
      },
      'draft',
      ADMIN_ACTOR,
    )

    expect(result.status).toBe('saved')
    const rows = await contentRows(meta.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.id).toBe(latest.id)
    expect(rows[0]?.clientRevisionToken).not.toBe('expected-token-abc')
  })

  it('saveBody with force=true bypasses CAS and writes an audit log line', async () => {
    const meta = await seedPage()
    const overwritten = await seedRevision(meta.id, {
      revisionNo: 9,
      status: 'draft',
      clientRevisionToken: 'server-side-newer',
    })

    const result = await saveBody(
      db,
      pageRevisionLifecycle,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        resolveMusicEmbeds: NO_MUSIC,
        authorId: 42,
        expectedClientRevisionToken: 'client-thought-this',
        force: true,
      },
      'draft',
      ADMIN_ACTOR,
    )
    expect(result.status).toBe('saved')

    expect(auditInfos()).toHaveLength(1)
    const auditEntry = auditInfos()[0]
    expect(auditEntry.msg).toBe('force_overwrite_save')
    const context = auditEntry.ctx
    const rows = await contentRows(meta.id)
    expect(rows).toHaveLength(1)
    expect(context).toMatchObject({
      mode: 'draft',
      actor: '42',
      pageMetaId: String(meta.id),
      overwrittenRevisionId: String(overwritten.id),
      overwrittenRevisionToken: 'server-side-newer',
      clientExpectedToken: 'client-thought-this',
      resultRevisionId: String(rows[0].id),
    })
    expect(rows[0]?.clientRevisionToken).not.toBe('server-side-newer')
  })

  it('saveBody with force=true on a no-op overwrite (matching tokens) skips the audit log', async () => {
    const meta = await seedPage()
    await seedRevision(meta.id, {
      revisionNo: 3,
      status: 'draft',
      clientRevisionToken: 'aligned-token',
    })

    const result = await saveBody(
      db,
      pageRevisionLifecycle,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        resolveMusicEmbeds: NO_MUSIC,
        authorId: null,
        expectedClientRevisionToken: 'aligned-token',
        force: true,
      },
      'draft',
      ADMIN_ACTOR,
    )

    expect(result.status).toBe('saved')
    expect(auditInfos()).toHaveLength(0)
  })

  it('publish translates a conflict back into the wire shape and leaves the meta row unpublished', async () => {
    const meta = await seedPage({ published: false, publishedRevisionId: null })
    const stale = await seedRevision(meta.id, {
      revisionNo: 4,
      status: 'draft',
      clientRevisionToken: 'newer-than-client',
    })

    const result = await saveBody(
      db,
      pageRevisionLifecycle,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        resolveMusicEmbeds: NO_MUSIC,
        authorId: null,
        expectedClientRevisionToken: 'stale-client',
        force: false,
      },
      'publish',
      ADMIN_ACTOR,
    )
    expect(result.status).toBe('conflict')
    if (result.status === 'conflict') {
      expect(result.latest.id).toBe(String(stale.id))
      expect(result.expectedToken).toBe('newer-than-client')
    }

    const row = await db.select().from(pageMetaTable).where(eq(pageMetaTable.id, meta.id))
    expect(row[0]?.published).toBe(false)
    expect(row[0]?.publishedRevisionId).toBeNull()
  })

  it('publish with force=true writes the audit log with mode="publish" and publishes the revision', async () => {
    const meta = await seedPage({ published: false, publishedRevisionId: null })
    const overwritten = await seedRevision(meta.id, {
      revisionNo: 12,
      status: 'draft',
      clientRevisionToken: 'srv-token',
    })

    const result = await saveBody(
      db,
      pageRevisionLifecycle,
      {
        settings: getBlogSettingsBundleSync(),
        entityId: meta.id,
        body: VALID_BODY,
        resolveMusicEmbeds: NO_MUSIC,
        authorId: 99,
        expectedClientRevisionToken: 'cli-token',
        force: true,
      },
      'publish',
      ADMIN_ACTOR,
    )
    expect(result.status).toBe('saved')

    expect(auditInfos()).toHaveLength(1)
    const auditEntry = auditInfos()[0]
    expect(auditEntry.msg).toBe('force_overwrite_save')
    expect(auditEntry.ctx).toMatchObject({
      mode: 'publish',
      actor: '99',
      pageMetaId: String(meta.id),
      overwrittenRevisionId: String(overwritten.id),
      overwrittenRevisionToken: 'srv-token',
      clientExpectedToken: 'cli-token',
    })

    const row = await db.select().from(pageMetaTable).where(eq(pageMetaTable.id, meta.id))
    expect(row[0]?.published).toBe(true)
    expect(row[0]?.publishedRevisionId).toBe(overwritten.id)
  })
})

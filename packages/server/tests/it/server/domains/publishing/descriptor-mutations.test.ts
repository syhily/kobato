import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { saveEntityMeta } from '@kobato/server/domains/publishing/mutations'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { adminActor } from '@kobato/server/tests/utils/session'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

const ADMIN_ACTOR = adminActor()

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
})

describe('posts/descriptor — createPostMeta published guard', () => {
  it('always creates with status=draft even when input says true', async () => {
    const dto = await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { title: 'Test', published: true },
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    expect(dto.published).toBe(false)

    const rows = await db.select().from(postMetaTable).where(eq(postMetaTable.slug, 'test'))
    expect(rows[0]?.published).toBe(false)
  })

  it('creates with status=draft when input omits the field', async () => {
    const dto = await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { title: 'Test' },
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    expect(dto.published).toBe(false)

    const rows = await db.select().from(postMetaTable).where(eq(postMetaTable.slug, 'test'))
    expect(rows[0]?.published).toBe(false)
  })
})

describe('posts/descriptor — updatePostMeta ignores published', () => {
  it('leaves existing status=published untouched even when input says false', async () => {
    const created = await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { title: 'Hello World', slug: 'hello-world' },
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    await db
      .update(postMetaTable)
      .set({ published: true })
      .where(eq(postMetaTable.id, Number(created.id)))

    const dto = await saveEntityMeta({
      kind: 'post',
      db: db,
      input: {
        id: Number(created.id),
        slug: 'hello-world',
        title: 'Updated',
        published: false,
      },
      id: {
        id: Number(created.id),
        slug: 'hello-world',
        title: 'Updated',
        published: false,
      }.id,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    expect(dto.title).toBe('Updated')

    const rows = await db
      .select()
      .from(postMetaTable)
      .where(eq(postMetaTable.id, Number(created.id)))
    expect(rows[0]?.published).toBe(true)
  })

  it('leaves existing status=draft untouched even when input says true', async () => {
    const created = await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { title: 'Hello World', slug: 'hello-world' },
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })

    const dto = await saveEntityMeta({
      kind: 'post',
      db: db,
      input: {
        id: Number(created.id),
        slug: 'hello-world',
        title: 'Updated',
        published: true,
      },
      id: {
        id: Number(created.id),
        slug: 'hello-world',
        title: 'Updated',
        published: true,
      }.id,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    expect(dto.title).toBe('Updated')

    const rows = await db
      .select()
      .from(postMetaTable)
      .where(eq(postMetaTable.id, Number(created.id)))
    expect(rows[0]?.published).toBe(false)
  })
})

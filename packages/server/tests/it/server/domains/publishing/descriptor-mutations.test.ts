import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { createPostMeta, updatePostMeta } from '@kobato/server/domains/publishing/mutations'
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
    const dto = await createPostMeta(db, { title: 'Test', published: true }, ADMIN_ACTOR, null)

    expect(dto.published).toBe(false)

    const rows = await db.select().from(postMetaTable).where(eq(postMetaTable.slug, 'test'))
    expect(rows[0]?.published).toBe(false)
  })

  it('creates with status=draft when input omits the field', async () => {
    const dto = await createPostMeta(db, { title: 'Test' }, ADMIN_ACTOR, null)

    expect(dto.published).toBe(false)

    const rows = await db.select().from(postMetaTable).where(eq(postMetaTable.slug, 'test'))
    expect(rows[0]?.published).toBe(false)
  })
})

describe('posts/descriptor — updatePostMeta ignores published', () => {
  it('leaves existing status=published untouched even when input says false', async () => {
    const created = await createPostMeta(db, { title: 'Hello World', slug: 'hello-world' }, ADMIN_ACTOR, null)
    await db
      .update(postMetaTable)
      .set({ published: true })
      .where(eq(postMetaTable.id, Number(created.id)))

    const dto = await updatePostMeta(
      db,
      {
        id: Number(created.id),
        slug: 'hello-world',
        title: 'Updated',
        published: false,
      },
      ADMIN_ACTOR,
    )
    expect(dto.title).toBe('Updated')

    const rows = await db
      .select()
      .from(postMetaTable)
      .where(eq(postMetaTable.id, Number(created.id)))
    expect(rows[0]?.published).toBe(true)
  })

  it('leaves existing status=draft untouched even when input says true', async () => {
    const created = await createPostMeta(db, { title: 'Hello World', slug: 'hello-world' }, ADMIN_ACTOR, null)

    const dto = await updatePostMeta(
      db,
      {
        id: Number(created.id),
        slug: 'hello-world',
        title: 'Updated',
        published: true,
      },
      ADMIN_ACTOR,
    )
    expect(dto.title).toBe('Updated')

    const rows = await db
      .select()
      .from(postMetaTable)
      .where(eq(postMetaTable.id, Number(created.id)))
    expect(rows[0]?.published).toBe(false)
  })
})

import { sqliteOf } from '@kobato/db/sqlite/database'
import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { postMutations } from '@kobato/server/domains/posts/descriptor'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
})

describe('posts/descriptor — postMutations.create published guard', () => {
  it('always creates with status=draft even when input says true', async () => {
    const dto = await postMutations.create(db, { title: 'Test', published: true }, null)

    expect(dto.published).toBe(false)

    const rows = await sqliteOf(db).select().from(postMetaTable).where(eq(postMetaTable.slug, 'test'))
    expect(rows[0]?.published).toBe(false)
  })

  it('creates with status=draft when input omits the field', async () => {
    const dto = await postMutations.create(db, { title: 'Test' }, null)

    expect(dto.published).toBe(false)

    const rows = await sqliteOf(db).select().from(postMetaTable).where(eq(postMetaTable.slug, 'test'))
    expect(rows[0]?.published).toBe(false)
  })
})

describe('posts/descriptor — postMutations.update ignores published', () => {
  it('leaves existing status=published untouched even when input says false', async () => {
    const created = await postMutations.create(db, { title: 'Hello World', slug: 'hello-world' }, null)
    await sqliteOf(db)
      .update(postMetaTable)
      .set({ published: true })
      .where(eq(postMetaTable.id, Number(created.id)))

    const dto = await postMutations.update(db, {
      id: Number(created.id),
      slug: 'hello-world',
      title: 'Updated',
      published: false,
    })
    expect(dto.title).toBe('Updated')

    const rows = await sqliteOf(db)
      .select()
      .from(postMetaTable)
      .where(eq(postMetaTable.id, Number(created.id)))
    expect(rows[0]?.published).toBe(true)
  })

  it('leaves existing status=draft untouched even when input says true', async () => {
    const created = await postMutations.create(db, { title: 'Hello World', slug: 'hello-world' }, null)

    const dto = await postMutations.update(db, {
      id: Number(created.id),
      slug: 'hello-world',
      title: 'Updated',
      published: true,
    })
    expect(dto.title).toBe('Updated')

    const rows = await sqliteOf(db)
      .select()
      .from(postMetaTable)
      .where(eq(postMetaTable.id, Number(created.id)))
    expect(rows[0]?.published).toBe(false)
  })
})

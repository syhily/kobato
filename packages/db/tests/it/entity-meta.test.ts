import {
  findEntityMetaById,
  findPublicEntityMetaBySlug,
  updateEntityMetaById,
} from '@kobato/db/sqlite/operations/content/entity-meta'
import { page as pageMetaTable } from '@kobato/db/sqlite/schema/page'
import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { clearAllTables, getTestDb } from '@kobato/db/tests/utils/integration-db'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  clearAllTables(db)
})

describe('entity-meta entity-typed lookups', () => {
  it('returns post rows that expose post-only columns without narrowing', () => {
    const inserted = db
      .insert(postMetaTable)
      .values({
        slug: 'typed-post',
        title: 'Typed post',
        visible: true,
        alias: ['legacy'],
        pinnedAt: new Date('2026-01-01T00:00:00.000Z'),
      })
      .returning()
      .all()[0]
    expect(inserted.slug).toBe('typed-post')
    expect(inserted.visible).toBe(true)
    expect(inserted.alias).toEqual(['legacy'])

    const byId = findEntityMetaById(db, 'post', inserted.id)
    expect(byId?.visible).toBe(true)
    expect(byId?.pinnedAt).toEqual(new Date('2026-01-01T00:00:00.000Z'))
    expect(byId?.alias).toEqual(['legacy'])

    const publicRow = findPublicEntityMetaBySlug(db, 'post', 'typed-post')
    expect(publicRow?.categoryId).toBeNull()
    expect(publicRow?.visible).toBe(true)
  })

  it('returns page rows that expose page-only columns without narrowing', () => {
    const inserted = db
      .insert(pageMetaTable)
      .values({ slug: 'typed-page', title: 'Typed page', showFriends: true })
      .returning()
      .all()[0]
    expect(inserted.slug).toBe('typed-page')
    expect(inserted.showFriends).toBe(true)

    const byId = findEntityMetaById(db, 'page', inserted.id)
    expect(byId?.showFriends).toBe(true)

    const publicRow = findPublicEntityMetaBySlug(db, 'page', 'typed-page')
    expect(publicRow?.showFriends).toBe(true)
  })

  it('returns updated post rows that expose post-only columns without narrowing', () => {
    const inserted = db
      .insert(postMetaTable)
      .values({ slug: 'patched-post', title: 'Patched post' })
      .returning()
      .all()[0]
    const updated = updateEntityMetaById(db, 'post', inserted.id, { visible: false, alias: ['renamed'] })
    expect(updated?.visible).toBe(false)
    expect(updated?.alias).toEqual(['renamed'])
    expect(updated?.pinnedAt).toBeNull()
  })

  it('returns updated page rows that expose page-only columns without narrowing', () => {
    const inserted = db
      .insert(pageMetaTable)
      .values({ slug: 'patched-page', title: 'Patched page' })
      .returning()
      .all()[0]
    const updated = updateEntityMetaById(db, 'page', inserted.id, { showFriends: true })
    expect(updated?.showFriends).toBe(true)
  })
})

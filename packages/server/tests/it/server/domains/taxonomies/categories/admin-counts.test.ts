import { sqliteOf } from '@kobato/db/sqlite/database'
import { post } from '@kobato/db/sqlite/schema/post'
import { category } from '@kobato/db/sqlite/schema/taxonomy'
import { beforeEach, describe, expect, it } from 'vitest'

import '../../../../../../src/render/warmup/content-cache'
import { clearAllTables, getTestDb } from '../../../../../utils/integration-db'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
})

describe('listCategoriesForAdmin', () => {
  it('counts published posts per category regardless of visibility or scheduled date', async () => {
    const [techRow, lifeRow] = await sqliteOf(db)
      .insert(category)
      .values([
        { name: 'Tech', slug: 'tech', cover: '', description: '', sortOrder: 0 },
        { name: 'Life', slug: 'life', cover: '', description: '', sortOrder: 1 },
      ])
      .returning()

    const future = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000)

    await sqliteOf(db)
      .insert(post)
      .values([
        {
          slug: 'tech-visible',
          title: 'Tech Visible',
          summary: '',
          cover: '',
          categoryId: techRow.id,
          visible: true,
          published: true,
          publishedAt: past,
          publishedRevisionId: 1,
        },
        {
          slug: 'tech-hidden',
          title: 'Tech Hidden',
          summary: '',
          cover: '',
          categoryId: techRow.id,
          visible: false,
          published: true,
          publishedAt: past,
          publishedRevisionId: 2,
        },
        {
          slug: 'tech-future',
          title: 'Tech Future',
          summary: '',
          cover: '',
          categoryId: techRow.id,
          visible: true,
          published: true,
          publishedAt: future,
          publishedRevisionId: 3,
        },
        {
          slug: 'tech-norev',
          title: 'Tech NoRev',
          summary: '',
          cover: '',
          categoryId: techRow.id,
          visible: true,
          published: true,
          publishedAt: past,
        },
        {
          slug: 'tech-draft',
          title: 'Tech Draft',
          summary: '',
          cover: '',
          categoryId: techRow.id,
          visible: true,
          published: false,
          publishedAt: past,
        },
        {
          slug: 'tech-deleted',
          title: 'Tech Deleted',
          summary: '',
          cover: '',
          categoryId: techRow.id,
          visible: true,
          published: true,
          publishedAt: past,
          deletedAt: new Date(),
        },
        {
          slug: 'life-post',
          title: 'Life Post',
          summary: '',
          cover: '',
          categoryId: lifeRow.id,
          visible: true,
          published: true,
          publishedAt: past,
          publishedRevisionId: 4,
        },
        {
          slug: 'uncategorized',
          title: 'Uncategorized',
          summary: '',
          cover: '',
          categoryId: null,
          visible: true,
          published: true,
          publishedAt: past,
          publishedRevisionId: 5,
        },
      ])

    const { listCategoriesForAdmin } =
      await import('../../../../../../src/domains/taxonomies/categories/services/query')
    const result = await listCategoriesForAdmin(db, {})

    expect(result.total).toBe(2)
    const tech = result.categories.find((c) => c.name === 'Tech')
    const life = result.categories.find((c) => c.name === 'Life')
    expect(tech?.postCount).toBe(3)
    expect(life?.postCount).toBe(1)
  })

  it('returns zero counts when no posts match', async () => {
    await sqliteOf(db)
      .insert(category)
      .values([{ name: 'Empty', slug: 'empty', cover: '', description: '', sortOrder: 0 }])

    const { listCategoriesForAdmin } =
      await import('../../../../../../src/domains/taxonomies/categories/services/query')
    const result = await listCategoriesForAdmin(db, {})

    expect(result.total).toBe(1)
    expect(result.categories[0]?.postCount).toBe(0)
  })

  it('list count and upsert-returned count agree (both exclude drafts)', async () => {
    const [cat] = await sqliteOf(db)
      .insert(category)
      .values({ name: 'Tech', slug: 'tech', cover: '', description: '', sortOrder: 0 })
      .returning()

    const past = new Date(Date.now() - 24 * 60 * 60 * 1000)
    await sqliteOf(db)
      .insert(post)
      .values([
        {
          slug: 'tech-published',
          title: 'Tech Published',
          summary: '',
          cover: '',
          categoryId: cat.id,
          visible: true,
          published: true,
          publishedAt: past,
          publishedRevisionId: 1,
        },
        {
          slug: 'tech-draft',
          title: 'Tech Draft',
          summary: '',
          cover: '',
          categoryId: cat.id,
          visible: true,
          published: false,
          publishedAt: past,
        },
      ])

    const { listCategoriesForAdmin } =
      await import('../../../../../../src/domains/taxonomies/categories/services/query')
    const { upsertAdminCategory } = await import('../../../../../../src/domains/taxonomies/categories/services/mutate')

    const list = await listCategoriesForAdmin(db, {})
    expect(list.categories.find((c) => c.name === 'Tech')?.postCount).toBe(1)

    const updated = await upsertAdminCategory(db, { id: cat.id, name: 'Tech', cover: '', description: '' })
    expect(updated.postCount).toBe(1)
  })
})

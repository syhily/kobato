import { beforeEach, describe, expect, it } from 'vitest'

import { sqliteOf } from '../../src/sqlite/database'
import { removePostSearchIndex, searchPostSlugs } from '../../src/sqlite/operations/content/post-search'
import { postSearchIndex } from '../../src/sqlite/schema/content'
import { post } from '../../src/sqlite/schema/post'
import { clearAllTables, getTestDb } from '../utils/integration-db'

const db = getTestDb()

beforeEach(() => {
  clearAllTables(db)
})

async function seedScheduledPost(): Promise<void> {
  const rows = await sqliteOf(db)
    .insert(post)
    .values({
      slug: 'scheduled',
      title: 'Scheduled Test',
      summary: '',
      published: true,
      publishedRevisionId: 1,
      publishedAt: new Date(Date.now() + 86_400_000),
    })
    .returning({ id: post.id })
  await sqliteOf(db).insert(postSearchIndex).values({ postId: rows[0]!.id, plainText: 'Scheduled Test' })
}

describe('removePostSearchIndex', () => {
  it('deletes the search index row without error', () => {
    expect(() => removePostSearchIndex(db, 9999)).not.toThrow()
  })
})

describe('searchPostSlugs', () => {
  it('excludes scheduled posts by default', async () => {
    await seedScheduledPost()
    await expect(searchPostSlugs(db, 'scheduled')).resolves.toEqual([])
  })

  it('includes scheduled posts when explicitly requested', async () => {
    await seedScheduledPost()
    await expect(searchPostSlugs(db, 'scheduled', { includeScheduled: true })).resolves.toEqual(['scheduled'])
  })
})

import { findTagNamesByPostId, findTagNamesByPostIds } from '@kobato/db/sqlite/operations/taxonomy/tag'
import { post } from '@kobato/db/sqlite/schema/post'
import { postTag } from '@kobato/db/sqlite/schema/post-tag'
import { tag } from '@kobato/db/sqlite/schema/taxonomy'
import { clearAllTables, getTestDb } from '@kobato/db/tests/utils/integration-db'
import { eq } from 'drizzle-orm'
import { describe, expect, it, beforeEach } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  clearAllTables(db)
})

async function seedPost(overrides: Partial<typeof post.$inferInsert> = {}) {
  const [row] = await db
    .insert(post)
    .values({
      slug: 'test-post',
      title: 'Test Post',
      summary: '',
      cover: '',
      published: true,
      commentsEnabled: true,
      showToc: false,
      showUpdated: false,
      visible: true,
      pinnedAt: null,
      categoryId: null,
      alias: [],
      publishedAt: new Date(),
      ...overrides,
    })
    .returning()
  return row!
}

async function seedTags(names: string[]) {
  const rows = await db
    .insert(tag)
    .values(names.map((name) => ({ name, slug: name })))
    .returning()
  return rows
}

function setPostTags(db: Parameters<typeof findTagNamesByPostIds>[0], postId: number, tagIds: number[]) {
  db.delete(postTag).where(eq(postTag.postId, postId)).run()
  if (tagIds.length) {
    db.insert(postTag)
      .values(tagIds.map((tagId) => ({ postId, tagId })))
      .run()
  }
}

describe('db/operations/post-tag', () => {
  describe('post tag assignment', () => {
    it('inserts junction rows for a post and resolves them back', async () => {
      const postRow = await seedPost()
      const tags = await seedTags(['typescript', 'react'])

      setPostTags(
        db,
        postRow.id,
        tags.map((t) => t.id),
      )

      const names = await findTagNamesByPostId(db, postRow.id)
      expect(names).toEqual(['react', 'typescript'])
    })

    it('replaces existing tags on subsequent calls', async () => {
      const postRow = await seedPost()
      const [t1, t2, t3] = await seedTags(['a', 'b', 'c'])

      setPostTags(db, postRow.id, [t1.id, t2.id])
      setPostTags(db, postRow.id, [t3.id])

      const names = await findTagNamesByPostId(db, postRow.id)
      expect(names).toEqual(['c'])
    })

    it('clears all tags when given an empty array', async () => {
      const postRow = await seedPost()
      const [t1] = await seedTags(['a'])

      setPostTags(db, postRow.id, [t1.id])
      setPostTags(db, postRow.id, [])

      const names = await findTagNamesByPostId(db, postRow.id)
      expect(names).toEqual([])
    })
  })

  describe('findTagNamesByPostIds', () => {
    it('returns a map of postId → tag names for multiple posts', async () => {
      const p1 = await seedPost({ slug: 'p1' })
      const p2 = await seedPost({ slug: 'p2' })
      const [t1, t2] = await seedTags(['alpha', 'beta'])

      setPostTags(db, p1.id, [t1.id])
      setPostTags(db, p2.id, [t1.id, t2.id])

      const map = await findTagNamesByPostIds(db, [p1.id, p2.id])
      expect(map.get(p1.id)).toEqual(['alpha'])
      expect(map.get(p2.id)).toEqual(['alpha', 'beta'])
    })

    it('returns an empty map for empty postIds array', async () => {
      const map = await findTagNamesByPostIds(db, [])
      expect(map.size).toBe(0)
    })

    it('returns an empty map when no tags are assigned', async () => {
      const p1 = await seedPost({ slug: 'p1' })
      const map = await findTagNamesByPostIds(db, [p1.id])
      expect(map.size).toBe(0)
    })

    it('omits unknown postIds from the result map', async () => {
      const p1 = await seedPost({ slug: 'p1' })
      const [t1] = await seedTags(['alpha'])
      setPostTags(db, p1.id, [t1.id])

      const map = await findTagNamesByPostIds(db, [p1.id, 999999])
      expect(map.size).toBe(1)
      expect(map.get(p1.id)).toEqual(['alpha'])
    })
  })

  describe('findTagNamesByPostId', () => {
    it('returns empty array for a post with no tags', async () => {
      const p1 = await seedPost({ slug: 'p1' })
      const names = await findTagNamesByPostId(db, p1.id)
      expect(names).toEqual([])
    })
  })
})

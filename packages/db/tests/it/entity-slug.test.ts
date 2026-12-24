import { SlugOccupiedError } from '@kobato/db/sqlite/operations/content/entity-meta'
import { assertSlugAvailable } from '@kobato/db/sqlite/operations/content/slug-registry'
import { slugRegistry } from '@kobato/db/sqlite/schema/config'
import { page } from '@kobato/db/sqlite/schema/page'
import { post } from '@kobato/db/sqlite/schema/post'
import { clearAllTables, getTestDb } from '@kobato/db/tests/utils/integration-db'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  clearAllTables(db)
})

async function seedPost(slug: string): Promise<number> {
  const rows = await db
    .insert(post)
    .values({ slug, title: `Post ${slug}`, published: true, publishedRevisionId: 1 })
    .returning({ id: post.id })
  return rows[0]!.id
}

async function seedPage(slug: string): Promise<number> {
  const rows = await db
    .insert(page)
    .values({ slug, title: `Page ${slug}` })
    .returning({ id: page.id })
  return rows[0]!.id
}

async function seedRegistryRow(slug: string, entityType: 'post' | 'page', entityId: number): Promise<void> {
  await db.insert(slugRegistry).values({ slug, entityType, entityId })
}

describe('assertSlugAvailable', () => {
  it('allows the slug when no own meta and no registry entry exists', () => {
    expect(() => assertSlugAvailable(db, 'post', 'hello', undefined)).not.toThrow()
  })

  it('throws CONFLICT when another own entity has the same slug', async () => {
    await seedPost('hello')

    expect(() => assertSlugAvailable(db, 'post', 'hello', 999)).toThrow(SlugOccupiedError)
    expect(() => assertSlugAvailable(db, 'post', 'hello', 999)).toThrow("slug 'hello' is taken by a post")
  })

  it('throws CONFLICT when a different entity type holds the slug', async () => {
    const pageId = await seedPage('hello')
    await seedRegistryRow('hello', 'page', pageId)

    expect(() => assertSlugAvailable(db, 'post', 'hello', undefined)).toThrow("slug 'hello' is taken by a page")
  })

  it('allows updating the same entity with its existing slug', async () => {
    const postId = await seedPost('hello')
    await seedRegistryRow('hello', 'post', postId)

    expect(() => assertSlugAvailable(db, 'post', 'hello', postId)).not.toThrow()
  })

  it('uses page wording for own-page collisions', async () => {
    await seedPage('about')

    expect(() => assertSlugAvailable(db, 'page', 'about', 999)).toThrow("slug 'about' is taken by a page")
  })
})

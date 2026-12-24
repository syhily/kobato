import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { postTag } from '@kobato/db/sqlite/schema/post-tag'
import { category as categoryTable, tag as tagTable } from '@kobato/db/sqlite/schema/taxonomy'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { eq } from 'drizzle-orm'
import '@kobato/server/render/warmup/content-cache'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
})

async function seedCategory(opts: Partial<typeof categoryTable.$inferInsert> = {}): Promise<number> {
  const rows = await db
    .insert(categoryTable)
    .values({
      name: opts.name ?? `Cat-${Math.random().toString(36).slice(2)}`,
      slug: opts.slug ?? `cat-${Math.random().toString(36).slice(2)}`,
      cover: opts.cover ?? '',
      description: opts.description ?? '',
      sortOrder: opts.sortOrder ?? 0,
      ...opts,
    })
    .returning({ id: categoryTable.id })
  return rows[0]!.id
}

async function seedTag(opts: Partial<typeof tagTable.$inferInsert> = {}): Promise<number> {
  const rows = await db
    .insert(tagTable)
    .values({
      name: opts.name ?? `Tag-${Math.random().toString(36).slice(2)}`,
      slug: opts.slug ?? `tag-${Math.random().toString(36).slice(2)}`,
      ...opts,
    })
    .returning({ id: tagTable.id })
  return rows[0]!.id
}

async function seedPublishedPost(
  categoryId?: number | null,
  opts: { title?: string; visible?: boolean; publishedAt?: Date } = {},
): Promise<number> {
  const rows = await db
    .insert(postMetaTable)
    .values({
      slug: `p-${Math.random().toString(36).slice(2)}`,
      title: opts.title ?? 'Post',
      published: true,
      publishedRevisionId: 1,
      publishedAt: opts.publishedAt ?? new Date('2020-01-01'),
      firstPublishedAt: new Date('2020-01-01'),
      categoryId: categoryId ?? null,
      visible: opts.visible ?? true,
    })
    .returning({ id: postMetaTable.id })
  return rows[0]!.id
}

function isDomainErrorWithEllipsizedPreview(err: unknown, itemCount: number): boolean {
  if (!isRecord(err) || !isRecord(err.descriptor) || !isRecord(err.descriptor.params)) {
    return false
  }
  const params = err.descriptor.params
  if (
    err.code !== 'CONFLICT' ||
    params.entity !== 'tag' ||
    params.name !== 'React' ||
    params.count !== 6 ||
    typeof params.preview !== 'string'
  ) {
    return false
  }
  return params.preview.endsWith('…') && params.preview.slice(0, -1).split(', ').length === itemCount
}

describe('taxonomies — uniqueness and delete guards (real db)', () => {
  it('throws CONFLICT with an ellipsized preview when more than five posts reference a tag', async () => {
    const { deleteUnusedTaxonomy } = await import('@kobato/server/domains/taxonomies/shared')
    const tagId = await seedTag({ name: 'React', slug: 'react' })
    for (let i = 0; i < 6; i++) {
      const postId = await seedPublishedPost(undefined, { title: String.fromCharCode(97 + i) })
      await db.insert(postTag).values({ postId, tagId })
    }
    const err = await deleteUnusedTaxonomy(db, 'tag', tagId).catch((e: unknown) => e)
    expect(isDomainErrorWithEllipsizedPreview(err, 5)).toBe(true)
  })

  it('reports a plain preview of up to five referencing titles without deleting the category', async () => {
    const { deleteUnusedTaxonomy } = await import('@kobato/server/domains/taxonomies/shared')
    const categoryId = await seedCategory({ name: 'Tech' })
    await seedPublishedPost(categoryId, { title: 'alpha' })
    await seedPublishedPost(categoryId, { title: 'beta' })
    const err = await deleteUnusedTaxonomy(db, 'category', categoryId).catch((e: unknown) => e)
    expect(err).toBeDefined()
    if (!isRecord(err) || !isRecord(err.descriptor) || !isRecord(err.descriptor.params)) {
      throw new Error('expected blocked-by-posts descriptor')
    }
    expect(err.descriptor.params.entity).toBe('category')
    expect(err.descriptor.params.count).toBe(2)
    const preview = err.descriptor.params.preview
    expect(typeof preview === 'string' && preview.split(', ').sort()).toEqual(['alpha', 'beta'])
  })

  it('rejects duplicate names and duplicate slugs on create and update, while allowing unchanged self values', async () => {
    const { assertUniqueTaxonomyNameAndSlug } = await import('@kobato/server/domains/taxonomies/shared')
    await seedTag({ name: 'Taken', slug: 'taken' })
    await expect(assertUniqueTaxonomyNameAndSlug(db, 'tag', { name: 'Taken', slug: 'fresh' })).rejects.toMatchObject({
      code: 'CONFLICT',
    })
    await expect(assertUniqueTaxonomyNameAndSlug(db, 'tag', { name: 'Fresh', slug: 'taken' })).rejects.toMatchObject({
      code: 'CONFLICT',
    })
    await assertUniqueTaxonomyNameAndSlug(db, 'tag', { id: 999, name: 'Fresh', slug: 'fresh' })
    const existingRows = await db.select().from(tagTable).where(eq(tagTable.slug, 'taken'))
    const existingId = existingRows[0]!.id
    await assertUniqueTaxonomyNameAndSlug(db, 'tag', { id: existingId, name: 'Taken', slug: 'taken' })
  })

  it('returns false deleting a missing taxonomy and deletes an unreferenced one', async () => {
    const { deleteUnusedTaxonomy } = await import('@kobato/server/domains/taxonomies/shared')
    expect(await deleteUnusedTaxonomy(db, 'tag', 999999)).toBe(false)
    const tagId = await seedTag({ name: 'Unused' })
    expect(await deleteUnusedTaxonomy(db, 'tag', tagId)).toBe(true)
    expect(await db.select().from(tagTable).where(eq(tagTable.id, tagId))).toHaveLength(0)
  })
})

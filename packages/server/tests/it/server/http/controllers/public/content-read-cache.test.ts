import { contentCategoriesListOutputSchema, contentPostBySlugOutputSchema } from '@kobato/api/contracts/public/content'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { post as postTable } from '@kobato/db/sqlite/schema/post'
import { category as categoryTable } from '@kobato/db/sqlite/schema/taxonomy'
import { flushAuditLog } from '@kobato/server/domains/audit/batcher'
import { adminCategoriesRouter } from '@kobato/server/http/controllers/admin/categories.controller'
import { adminPostsRouter } from '@kobato/server/http/controllers/admin/posts.controller'
import { initAllBatchers, resetAllBatchers } from '@kobato/server/infra/db/batcher-registry'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { emptyLexicalBody } from '@kobato/server/tests/utils/lexical'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { callRpc, parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { call } from '@orpc/server'
import '@kobato/server/render/warmup/content-cache'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const categoriesReadSchema = contentCategoriesListOutputSchema
const postDetailReadSchema = contentPostBySlugOutputSchema

const db = getTestDb()

let seq = 0

beforeEach(async () => {
  await clearAllTables(db)
  initAllBatchers(getTestDatabaseHandle())
})

afterEach(async () => {
  await flushAuditLog()
  await resetAllBatchers()
})

function categoryNamesOf(body: CategoryListBody): string[] {
  return 'categories' in body ? body.categories.map((c) => c.name) : []
}

type CategoryListBody = { categories: { name: string }[] } | { kind: 'not-modified'; etag: string }
interface RpcEnvelope<T> {
  etag: string | null
  body: T
}

async function readCategories(): Promise<RpcEnvelope<CategoryListBody>> {
  const res = await callRpc('/public/content/categories/list', {}, makePublicCtx({ db }))
  return { etag: res.headers.get('ETag'), body: await parseRpcJson(res, categoriesReadSchema) }
}

async function readPost(slug: string, ifNoneMatch?: string): Promise<Response> {
  return callRpc(
    '/public/content/posts/bySlug',
    { slug },
    makePublicCtx({ db }),
    ifNoneMatch === undefined ? undefined : { 'If-None-Match': ifNoneMatch },
  )
}

async function seedCategory(name: string): Promise<void> {
  seq += 1
  await db.insert(categoryTable).values({ name, slug: `cat-${seq}`, cover: '' })
}

async function seedPost(slug: string, title: string): Promise<number> {
  const rows = await db
    .insert(postTable)
    .values({ slug, title, published: true, publishedAt: new Date('2026-01-01T00:00:00.000Z') })
    .returning({ id: postTable.id })
  const postId = rows[0]!.id
  const revisions = await db
    .insert(contentTable)
    .values({ type: 'post', ownerId: postId, revisionNo: 1, status: 'published', body: emptyLexicalBody() })
    .returning({ id: contentTable.id })
  await db.update(postTable).set({ publishedRevisionId: revisions[0]!.id }).where(eq(postTable.id, postId))
  return postId
}

describe('public content read cache', () => {
  it('serves categories.list from the cache until an admin write revalidates it', async () => {
    await seedCategory('Tech')

    const first = await readCategories()
    expect(first.body).toMatchObject({ categories: [{ name: 'Tech' }] })

    await seedCategory('News')

    const cached = await readCategories()
    expect(categoryNamesOf(cached.body)).toEqual(['Tech'])

    await call(
      adminCategoriesRouter.upsert,
      { name: 'Life', cover: 'https://example.com/cover.png' },
      { context: makeAuthedCtx({ db }) },
    )

    const fresh = await readCategories()
    expect(categoryNamesOf(fresh.body)).toEqual(expect.arrayContaining(['Tech', 'News', 'Life']))
  })

  it('answers not-modified from a cached entry without recomputing the listing', async () => {
    await seedCategory('Tech')

    const first = await readCategories()
    const res = await callRpc(
      '/public/content/categories/list',
      {},
      makePublicCtx({ db }),
      first.etag === null ? undefined : { 'If-None-Match': first.etag },
    )
    expect(await parseRpcJson(res, categoriesReadSchema)).toEqual({ kind: 'not-modified', etag: first.etag })
  })

  it('serves posts.bySlug from the cache until an admin delete revalidates it', async () => {
    const postId = await seedPost('cached-post', 'Original Title')

    const firstBody = await parseRpcJson(await readPost('cached-post'), postDetailReadSchema)
    expect('post' in firstBody && firstBody.post.title).toBe('Original Title')

    await db.update(postTable).set({ title: 'Changed Title' }).where(eq(postTable.id, postId))

    const cachedBody = await parseRpcJson(await readPost('cached-post'), postDetailReadSchema)
    expect('post' in cachedBody && cachedBody.post.title).toBe('Original Title')

    await call(adminPostsRouter.delete, { id: String(postId) }, { context: makeAuthedCtx({ db }) })

    const fresh = await readPost('cached-post')
    expect(fresh.status).toBe(404)
  })

  it('answers not-modified for a detail repeat with the cached etag', async () => {
    await seedPost('cached-post', 'Original Title')

    const firstRes = await readPost('cached-post')
    const etag = firstRes.headers.get('ETag')
    expect(etag).toBeTruthy()

    const repeatedRes = await readPost('cached-post', etag!)
    expect(repeatedRes.headers.get('ETag')).toBe(etag)
    expect(await parseRpcJson(repeatedRes, postDetailReadSchema)).toEqual({ kind: 'not-modified', etag })
  })
})

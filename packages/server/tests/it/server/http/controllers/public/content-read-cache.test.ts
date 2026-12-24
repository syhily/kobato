import { sqliteOf } from '@kobato/db/sqlite/database'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { post as postTable } from '@kobato/db/sqlite/schema/post'
import { category as categoryTable } from '@kobato/db/sqlite/schema/taxonomy'
import { call } from '@orpc/server'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { flushAuditLog } from '../../../../../../src/domains/audit/services/batcher'
import { adminCategoriesRouter } from '../../../../../../src/http/controllers/admin/categories.controller'
import { adminPostsRouter } from '../../../../../../src/http/controllers/admin/posts.controller'
import { initAllBatchers, resetAllBatchers } from '../../../../../../src/infra/db/batcher-registry'
import { clearAllTables, getTestDatabaseHandle, getTestDb } from '../../../../../utils/integration-db'
import { emptyLexicalBody } from '../../../../../utils/lexical'
import { makeAuthedCtx, makePublicCtx } from '../../../../../utils/mock-ctx'
import '../../../../../../src/render/warmup/content-cache'
import { callRpc, parseRpcJson } from '../../../../../utils/rpc-call'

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

type CategoryListResult = { kind: string; etag?: string; payload?: { categories: { name: string }[] } }
type PostDetailResult = { kind: string; etag?: string | null; payload?: { post: { title: string } } }

async function readCategories(): Promise<CategoryListResult> {
  const res = await callRpc('/public/content/categories/list', {}, makePublicCtx({ db }))
  return parseRpcJson<CategoryListResult>(res)
}

async function readPost(slug: string, ifNoneMatch?: string): Promise<Response> {
  return callRpc(
    '/public/content/posts/bySlug',
    ifNoneMatch === undefined ? { slug } : { slug, ifNoneMatch },
    makePublicCtx({ db }),
  )
}

async function seedCategory(name: string): Promise<void> {
  seq += 1
  await sqliteOf(db)
    .insert(categoryTable)
    .values({ name, slug: `cat-${seq}`, cover: '' })
}

async function seedPost(slug: string, title: string): Promise<number> {
  const rows = await sqliteOf(db)
    .insert(postTable)
    .values({ slug, title, published: true, publishedAt: new Date('2026-01-01T00:00:00.000Z') })
    .returning({ id: postTable.id })
  const postId = rows[0]!.id
  const revisions = await sqliteOf(db)
    .insert(contentTable)
    .values({ type: 'post', ownerId: postId, revisionNo: 1, status: 'published', body: emptyLexicalBody() })
    .returning({ id: contentTable.id })
  await sqliteOf(db).update(postTable).set({ publishedRevisionId: revisions[0]!.id }).where(eq(postTable.id, postId))
  return postId
}

describe('public content read cache', () => {
  it('serves categories.list from the cache until an admin write revalidates it', async () => {
    await seedCategory('Tech')

    const first = await readCategories()
    expect(first.kind).toBe('ok')
    expect(first.payload?.categories.map((category) => category.name)).toEqual(['Tech'])

    await seedCategory('News')

    const cached = await readCategories()
    expect(cached.payload?.categories.map((category) => category.name)).toEqual(['Tech'])

    await call(
      adminCategoriesRouter.upsert,
      { name: 'Life', cover: 'https://example.com/cover.png' },
      { context: makeAuthedCtx({ db }) },
    )

    const fresh = await readCategories()
    expect(fresh.payload?.categories.map((category) => category.name)).toEqual(
      expect.arrayContaining(['Tech', 'News', 'Life']),
    )
  })

  it('answers not-modified from a cached entry without recomputing the listing', async () => {
    await seedCategory('Tech')

    const first = await readCategories()
    const res = await callRpc('/public/content/categories/list', { ifNoneMatch: first.etag }, makePublicCtx({ db }))
    const repeated = await parseRpcJson<{ kind: string }>(res)
    expect(repeated.kind).toBe('not-modified')
  })

  it('serves posts.bySlug from the cache until an admin delete revalidates it', async () => {
    const postId = await seedPost('cached-post', 'Original Title')

    const first = await parseRpcJson<PostDetailResult>(await readPost('cached-post'))
    expect(first.kind).toBe('ok')
    expect(first.payload?.post.title).toBe('Original Title')

    await sqliteOf(db).update(postTable).set({ title: 'Changed Title' }).where(eq(postTable.id, postId))

    const cached = await parseRpcJson<PostDetailResult>(await readPost('cached-post'))
    expect(cached.payload?.post.title).toBe('Original Title')

    await call(adminPostsRouter.delete, { id: String(postId) }, { context: makeAuthedCtx({ db }) })

    const fresh = await readPost('cached-post')
    expect(fresh.status).toBe(404)
  })

  it('answers not-modified for a detail repeat with the cached etag', async () => {
    await seedPost('cached-post', 'Original Title')

    const first = await parseRpcJson<PostDetailResult>(await readPost('cached-post'))
    expect(first.etag).toBeTruthy()

    const repeated = await parseRpcJson<PostDetailResult>(await readPost('cached-post', first.etag!))
    expect(repeated.kind).toBe('not-modified')
    expect(repeated.etag).toBe(first.etag)
  })
})

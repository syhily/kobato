import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { slugRegistry } from '@kobato/db/sqlite/schema/config'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx } from '@kobato/server/tests/utils/mock-ctx'
import { callRpc, parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import z from 'zod'

const rpcResultSchema1 = z.looseObject({ post: z.looseObject({ id: verbatimStringSchema }) })
const rpcResultSchema2 = z.looseObject({ success: z.boolean(), warning: z.optional(verbatimStringSchema) })
const rpcResultSchema3 = z.looseObject({ page: z.looseObject({ id: verbatimStringSchema }) })

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
})

describe('integration / admin posts restore', () => {
  it('returns a warning when the slug was claimed by another post during deletion', async () => {
    const ctx = makeAuthedCtx({ role: 'admin', db })

    const createA = await callRpc(
      '/admin/posts/upsertMeta',
      { title: 'Post A', slug: 'shared-slug', summary: '', tags: [] },
      ctx,
    )
    expect(createA.status).toBe(200)
    const a = await parseRpcJson(createA, rpcResultSchema1)

    const deleteRes = await callRpc('/admin/posts/delete', { id: a.post.id }, ctx)
    expect(deleteRes.status).toBe(200)

    await db.insert(slugRegistry).values({
      slug: 'shared-slug',
      entityType: 'post',
      entityId: 999999,
    })

    const restoreRes = await callRpc('/admin/posts/restore', { id: a.post.id }, ctx)
    expect(restoreRes.status).toBe(200)
    const restored = await parseRpcJson(restoreRes, rpcResultSchema2)
    expect(restored.success).toBe(true)
    expect(restored.warning).toBeTruthy()
    expect(restored.warning).toContain('shared-slug')

    const owner = db.select().from(slugRegistry).where(eq(slugRegistry.slug, 'shared-slug')).get() ?? null
    expect(owner).not.toBeNull()
    expect(owner?.entityType).toBe('post')
    expect(owner?.entityId).toBe(999999)
  })

  it('restores cleanly when no conflict exists', async () => {
    const ctx = makeAuthedCtx({ role: 'admin', db })

    const createRes = await callRpc(
      '/admin/posts/upsertMeta',
      { title: 'Lonely Post', slug: 'lonely-post', summary: '', tags: [] },
      ctx,
    )
    expect(createRes.status).toBe(200)
    const created = await parseRpcJson(createRes, rpcResultSchema1)

    const deleteRes = await callRpc('/admin/posts/delete', { id: created.post.id }, ctx)
    expect(deleteRes.status).toBe(200)

    const restoreRes = await callRpc('/admin/posts/restore', { id: created.post.id }, ctx)
    expect(restoreRes.status).toBe(200)
    const restored = await parseRpcJson(restoreRes, rpcResultSchema2)
    expect(restored.success).toBe(true)
    expect(restored.warning).toBeUndefined()

    const owner = db.select().from(slugRegistry).where(eq(slugRegistry.slug, 'lonely-post')).get() ?? null
    expect(owner).not.toBeNull()
    expect(owner?.entityType).toBe('post')
    expect(owner?.entityId).toBe(Number(created.post.id))
  })

  it('returns a warning when the slug was claimed by a page during deletion', async () => {
    const ctx = makeAuthedCtx({ role: 'admin', db })

    const createPost = await callRpc(
      '/admin/posts/upsertMeta',
      { title: 'Post A', slug: 'cross-slug', summary: '', tags: [] },
      ctx,
    )
    expect(createPost.status).toBe(200)
    const post = await parseRpcJson(createPost, rpcResultSchema1)

    const deleteRes = await callRpc('/admin/posts/delete', { id: post.post.id }, ctx)
    expect(deleteRes.status).toBe(200)

    const createPage = await callRpc(
      '/admin/pages/upsertMeta',
      { title: 'Page B', slug: 'cross-slug', summary: '' },
      ctx,
    )
    expect(createPage.status).toBe(200)
    const page = await parseRpcJson(createPage, rpcResultSchema3)

    const restoreRes = await callRpc('/admin/posts/restore', { id: post.post.id }, ctx)
    expect(restoreRes.status).toBe(200)
    const restored = await parseRpcJson(restoreRes, rpcResultSchema2)
    expect(restored.success).toBe(true)
    expect(restored.warning).toBeTruthy()
    expect(restored.warning).toContain('cross-slug')
    expect(restored.warning).toContain('页面')

    const owner = db.select().from(slugRegistry).where(eq(slugRegistry.slug, 'cross-slug')).get() ?? null
    expect(owner?.entityType).toBe('page')
    expect(owner?.entityId).toBe(Number(page.page.id))
  })
})

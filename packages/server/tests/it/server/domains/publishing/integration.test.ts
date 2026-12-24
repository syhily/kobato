import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { callRpc, parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { beforeEach, describe, expect, it } from 'vitest'
import z from 'zod'

const rpcResultSchema1 = z.looseObject({
  post: z.looseObject({ id: verbatimStringSchema, slug: verbatimStringSchema, title: verbatimStringSchema }),
})
const rpcResultSchema2 = z.looseObject({
  posts: z.array(z.looseObject({ id: verbatimStringSchema, title: verbatimStringSchema })),
  total: z.number(),
  hasMore: z.boolean(),
})
const rpcResultSchema3 = z.looseObject({
  post: z.looseObject({ id: verbatimStringSchema, contentLanguage: z.union([verbatimStringSchema, z.null()]) }),
})
const rpcResultSchema4 = z.looseObject({
  post: z.looseObject({ contentLanguage: z.union([verbatimStringSchema, z.null()]) }),
})
const rpcResultSchema5 = z.looseObject({ post: z.looseObject({ id: verbatimStringSchema }) })
const rpcResultSchema6 = z.looseObject({
  code: verbatimStringSchema,
  data: z.looseObject({
    descriptor: z.looseObject({ messageKey: verbatimStringSchema }),
    issues: z.array(
      z.looseObject({ path: z.optional(z.array(verbatimStringSchema)), code: z.optional(verbatimStringSchema) }),
    ),
  }),
})

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
})

describe('integration / admin posts', () => {
  it('creates a post via upsert-meta and lists it', async () => {
    const ctx = makeAuthedCtx({ role: 'admin', db })

    const createRes = await callRpc(
      '/admin/posts/upsertMeta',
      {
        title: 'Hello Integration',
        summary: '',
        tags: [],
      },
      ctx,
    )
    expect(createRes.status).toBe(200)
    const created = await parseRpcJson(createRes, rpcResultSchema1)
    expect(created.post.title).toBe('Hello Integration')
    expect(created.post.slug).toBe('hello-integration')

    const listRes = await callRpc('/admin/posts/list', { offset: 0, limit: 10 }, ctx)
    expect(listRes.status).toBe(200)
    const list = await parseRpcJson(listRes, rpcResultSchema2)
    expect(list.total).toBe(1)
    expect(list.posts[0]?.title).toBe('Hello Integration')
  })

  it('rejects unauthenticated list requests', async () => {
    const ctx = makePublicCtx({ db })
    const res = await callRpc('/admin/posts/list', { offset: 0, limit: 10 }, ctx)
    expect(res.status).toBe(401)
  })

  it('round-trips contentLanguage as a canonical BCP 47 tag', async () => {
    const ctx = makeAuthedCtx({ role: 'admin', db })

    const createRes = await callRpc(
      '/admin/posts/upsertMeta',
      { title: '中文正文', summary: '', tags: [], contentLanguage: 'zh-hant-tw' },
      ctx,
    )
    expect(createRes.status).toBe(200)
    const created = await parseRpcJson(createRes, rpcResultSchema3)
    expect(created.post.contentLanguage).toBe('zh-Hant-TW')

    const getRes = await callRpc('/admin/posts/get', { id: created.post.id }, ctx)
    const detail = await parseRpcJson(getRes, rpcResultSchema4)
    expect(detail.post.contentLanguage).toBe('zh-Hant-TW')
  })

  it('keeps contentLanguage untouched when the update omits it and clears it on null', async () => {
    const ctx = makeAuthedCtx({ role: 'admin', db })
    const createRes = await callRpc(
      '/admin/posts/upsertMeta',
      { title: 'Roundtrip', summary: '', tags: [], contentLanguage: 'ja' },
      ctx,
    )
    const created = await parseRpcJson(createRes, rpcResultSchema5)

    const keepRes = await callRpc(
      '/admin/posts/upsertMeta',
      { id: created.post.id, title: 'Roundtrip renamed', summary: '', tags: [] },
      ctx,
    )
    const kept = await parseRpcJson(keepRes, rpcResultSchema4)
    expect(kept.post.contentLanguage).toBe('ja')

    const clearRes = await callRpc(
      '/admin/posts/upsertMeta',
      { id: created.post.id, title: 'Roundtrip renamed', summary: '', tags: [], contentLanguage: null },
      ctx,
    )
    const cleared = await parseRpcJson(clearRes, rpcResultSchema4)
    expect(cleared.post.contentLanguage).toBeNull()
  })

  it('rejects a malformed tag with a descriptor and the contentLanguage path', async () => {
    const ctx = makeAuthedCtx({ role: 'admin', db })
    const res = await callRpc(
      '/admin/posts/upsertMeta',
      { title: 'Bad tag', summary: '', tags: [], contentLanguage: 'zh_CN' },
      ctx,
    )
    expect(res.status).toBe(400)
    const body = await parseRpcJson(res, rpcResultSchema6)
    expect(body.code).toBe('BAD_REQUEST')
    expect(body.data.descriptor.messageKey).toBe('admin.editor.contentLanguage.error')
    expect(body.data.issues[0]).toMatchObject({ path: ['contentLanguage'], code: 'custom' })
  })

  it('leaves contentLanguage unset for a post created without it', async () => {
    const ctx = makeAuthedCtx({ role: 'admin', db })
    const res = await callRpc('/admin/posts/upsertMeta', { title: 'No language', summary: '', tags: [] }, ctx)
    const created = await parseRpcJson(res, rpcResultSchema4)
    expect(created.post.contentLanguage).toBeNull()
  })
})

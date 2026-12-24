import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { callRpc, parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { beforeEach, describe, expect, it } from 'vitest'
import z from 'zod'

const rpcResultSchema1 = z.looseObject({
  page: z.looseObject({ id: verbatimStringSchema, slug: verbatimStringSchema, title: verbatimStringSchema }),
})
const rpcResultSchema2 = z.looseObject({
  pages: z.array(z.looseObject({ id: verbatimStringSchema, title: verbatimStringSchema })),
  total: z.number(),
  hasMore: z.boolean(),
})
const rpcResultSchema3 = z.looseObject({
  page: z.looseObject({ id: verbatimStringSchema, contentLanguage: z.union([verbatimStringSchema, z.null()]) }),
})
const rpcResultSchema4 = z.looseObject({
  code: verbatimStringSchema,
  data: z.looseObject({
    descriptor: z.looseObject({ messageKey: verbatimStringSchema }),
    issues: z.array(z.looseObject({ path: z.optional(z.array(verbatimStringSchema)) })),
  }),
})

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
})

describe('integration / admin pages', () => {
  it('creates a page via upsert-meta and lists it', async () => {
    const ctx = makeAuthedCtx({ role: 'admin', db })

    const createRes = await callRpc(
      '/admin/pages/upsertMeta',
      {
        title: 'About Us',
        summary: '',
        slug: 'about',
      },
      ctx,
    )
    expect(createRes.status).toBe(200)
    const created = await parseRpcJson(createRes, rpcResultSchema1)
    expect(created.page.title).toBe('About Us')
    expect(created.page.slug).toBe('about')

    const listRes = await callRpc('/admin/pages/list', { offset: 0, limit: 10 }, ctx)
    expect(listRes.status).toBe(200)
    const list = await parseRpcJson(listRes, rpcResultSchema2)
    expect(list.total).toBe(1)
    expect(list.pages[0]?.title).toBe('About Us')
  })

  it('rejects unauthenticated list requests', async () => {
    const ctx = makePublicCtx({ db })
    const res = await callRpc('/admin/pages/list', { offset: 0, limit: 10 }, ctx)
    expect(res.status).toBe(401)
  })

  it('round-trips contentLanguage and rejects a malformed tag with a descriptor', async () => {
    const ctx = makeAuthedCtx({ role: 'admin', db })

    const createRes = await callRpc(
      '/admin/pages/upsertMeta',
      { title: 'About', summary: '', slug: 'about', contentLanguage: 'ko-kr' },
      ctx,
    )
    expect(createRes.status).toBe(200)
    const created = await parseRpcJson(createRes, rpcResultSchema3)
    expect(created.page.contentLanguage).toBe('ko-KR')

    const badRes = await callRpc(
      '/admin/pages/upsertMeta',
      { id: created.page.id, title: 'About', summary: '', slug: 'about', contentLanguage: 'not a tag' },
      ctx,
    )
    expect(badRes.status).toBe(400)
    const body = await parseRpcJson(badRes, rpcResultSchema4)
    expect(body.code).toBe('BAD_REQUEST')
    expect(body.data.descriptor.messageKey).toBe('admin.editor.contentLanguage.error')
    expect(body.data.issues[0]?.path).toEqual(['contentLanguage'])
  })
})

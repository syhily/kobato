import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { makeCommentBody } from '@kobato/api/tests/utils/catalog'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { callRpc, parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { beforeEach, describe, expect, it } from 'vitest'
import z from 'zod'

const rpcResultSchema1 = z.looseObject({
  pages: z.array(z.looseObject({ id: verbatimStringSchema, commentPublicId: verbatimStringSchema })),
  total: z.number(),
})

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
})

describe('integration / public comments', () => {
  it('rejects an XSS payload in a comment body link href', async () => {
    const adminCtx = makeAuthedCtx({ role: 'admin', db })
    const publicCtx = makePublicCtx({ db })

    const pageRes = await callRpc(
      '/admin/pages/upsertMeta',
      { title: 'Commentable Page', summary: '', slug: 'commentable' },
      adminCtx,
    )
    expect(pageRes.status).toBe(200)

    const listRes = await callRpc('/admin/pages/list', { offset: 0, limit: 1 }, adminCtx)
    expect(listRes.status).toBe(200)
    const list = await parseRpcJson(listRes, rpcResultSchema1)
    const page = list.pages[0]!

    const res = await callRpc(
      '/public/comments/replyComment',
      {
        page_key: page.commentPublicId,
        name: 'Guest',
        email: 'guest@example.com',
        body: makeCommentBody("[click](javascript:alert('xss'))"),
      },
      publicCtx,
    )
    expect(res.status).toBe(400)
  })

  it('rejects a comment body exceeding 10,000 characters', async () => {
    const adminCtx = makeAuthedCtx({ role: 'admin', db })
    const publicCtx = makePublicCtx({ db })

    const pageRes = await callRpc(
      '/admin/pages/upsertMeta',
      { title: 'Commentable Page', summary: '', slug: 'commentable' },
      adminCtx,
    )
    expect(pageRes.status).toBe(200)

    const listRes = await callRpc('/admin/pages/list', { offset: 0, limit: 1 }, adminCtx)
    expect(listRes.status).toBe(200)
    const list = await parseRpcJson(listRes, rpcResultSchema1)
    const page = list.pages[0]!

    const longText = 'a'.repeat(10_001)
    const res = await callRpc(
      '/public/comments/replyComment',
      {
        page_key: page.commentPublicId,
        name: 'Guest',
        email: 'guest@example.com',
        body: makeCommentBody(longText),
      },
      publicCtx,
    )
    expect(res.status).toBe(400)
    const body = await res.text()
    expect(body).toContain('最多')
  })
})

import { beforeEach, describe, expect, it } from 'vitest'

import { clearAllTables, getTestDb } from '../../../../utils/integration-db'
import { lexicalBodyWith, lexicalParagraph } from '../../../../utils/lexical'
import { makeAuthedCtx } from '../../../../utils/mock-ctx'
import '../../../../../src/render/warmup/content-cache'
import { callRpc, parseRpcJson } from '../../../../utils/rpc-call'

const db = getTestDb()

beforeEach(async () => {
  await clearAllTables(db)
})

describe('integration / draft publish flow', () => {
  it('creates a post, saves a draft, and publishes it', async () => {
    const ctx = makeAuthedCtx({ role: 'admin', db })

    const createRes = await callRpc('/admin/posts/upsertMeta', { title: 'Draft Post', summary: '', tags: [] }, ctx)
    expect(createRes.status).toBe(200)
    const { post } = await parseRpcJson<{ post: { id: string } }>(createRes)

    const draftRes = await callRpc(
      '/admin/posts/saveDraft',
      {
        id: post.id,
        body: lexicalBodyWith([lexicalParagraph('hello')]),
      },
      ctx,
    )
    expect(draftRes.status).toBe(200)

    const publishRes = await callRpc(
      '/admin/posts/publishLatest',
      {
        id: post.id,
        body: lexicalBodyWith([lexicalParagraph('published')]),
      },
      ctx,
    )
    expect(publishRes.status).toBe(200)

    const listRes = await callRpc('/admin/posts/list', { offset: 0, limit: 10 }, ctx)
    expect(listRes.status).toBe(200)
    const list = await parseRpcJson<{ posts: { id: string; published: boolean }[]; total: number }>(listRes)
    expect(list.total).toBe(1)
    expect(list.posts[0]?.published).toBe(true)
  })
})

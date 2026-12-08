import { e2eEnv } from '@kobato/pack/instance/client/e2e-env'
import { getPublicCsrfToken, SuiteClient } from '@kobato/pack/instance/client/http'
import { describe, expect, it } from 'vitest'

const env = e2eEnv()

const COMMENT_BODY = 'e2e 评论旅程标记 **加粗片段**'

const COMMENT_BODY_RENDERED = 'e2e 评论旅程标记 <strong>加粗片段</strong>'

function makePostBody(text: string) {
  return {
    root: {
      type: 'root',
      version: 1,
      direction: 'ltr',
      format: '',
      indent: 0,
      children: [
        {
          type: 'paragraph',
          version: 1,
          direction: 'ltr',
          format: '',
          indent: 0,
          children: [{ type: 'extended-text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text }],
        },
      ],
    },
  }
}

interface CommentListJson {
  comments: Array<{ id: string; name: string; isPending: boolean | null }>
}

function scrapePageKey(html: string): string {
  const input = /<input[^>]*name="page_key"[^>]*>/.exec(html)
  const value = input?.[0].match(/value="([^"]+)"/)
  if (!value?.[1]) {
    throw new Error('no page_key hidden input on the post detail page')
  }
  return value[1]
}

describe('public comments flow (HTTP e2e)', () => {
  it('guest reply → moderation hold → admin approve → publicly visible', async () => {
    const admin = new SuiteClient(env.baseUrl, { timeoutMs: null })
    const { flow } = await admin.login({ email: env.adminEmail, password: env.adminPassword })
    expect(flow.type, `login answered ${flow.type}: ${flow.message ?? '(no message)'}`).toBe('redirect')
    const csrfToken = await admin.adminCsrf()

    const createdAnswer = await admin.rpc<{ post: { id: string | number } }>(
      '/admin/posts/upsertMeta',
      { title: 'E2E Comments', slug: 'e2e-comments', published: true, publishedAt: new Date().toISOString() },
      { csrfToken },
    )
    expect(createdAnswer.status).toBe(200)
    const created = await createdAnswer.json()
    const postId = String(created.post.id)

    const publishedAnswer = await admin.rpc(
      '/admin/posts/publishLatest',
      {
        id: postId,
        body: makePostBody('e2e 评论宿主正文'),
      },
      { csrfToken },
    )
    expect(publishedAnswer.status).toBe(200)

    try {
      const guest = new SuiteClient(env.publicBaseUrl, { timeoutMs: null })
      const detail = await guest.get('/posts/e2e-comments')
      expect(detail.status).toBe(200)
      const pageKey = scrapePageKey(await detail.text())
      const guestCsrf = await getPublicCsrfToken(guest, '/posts/e2e-comments')

      const replyAnswer = await guest.rpc<{ comment: { id: string; isPending: boolean | null } }>(
        '/public/comments/replyComment',
        { page_key: pageKey, name: 'E2E Guest', email: 'e2e-guest@example.com', body: COMMENT_BODY },
        { csrfToken: guestCsrf },
      )
      expect(replyAnswer.status).toBe(200)
      const reply = await replyAnswer.json()
      expect(reply.comment.id).toBeTruthy()
      expect(reply.comment.isPending).toBe(true)
      const commentId = reply.comment.id

      const anon = new SuiteClient(env.publicBaseUrl, { timeoutMs: null })
      const anonCsrf = await getPublicCsrfToken(anon, '/')
      const hiddenAnswer = await anon.rpc<CommentListJson>(
        '/public/comments/loadComments',
        { page_key: pageKey, offset: 0 },
        { csrfToken: anonCsrf },
      )
      expect(hiddenAnswer.status).toBe(200)
      const hidden = await hiddenAnswer.json()
      expect(hidden.comments.map((c) => c.id)).not.toContain(commentId)

      const queueAnswer = await admin.rpc<{ comments: Array<{ id: string; content: string | null }> }>(
        '/admin/comments/loadAll',
        { offset: 0, limit: 20, status: 'pending' },
        { csrfToken },
      )
      expect(queueAnswer.status).toBe(200)
      const queue = await queueAnswer.json()
      expect(queue.comments.map((c) => c.id)).toContain(commentId)

      const approvedAnswer = await admin.rpc('/admin/comments/approve', { commentId }, { csrfToken })
      expect(approvedAnswer.status).toBe(200)

      const visibleAnswer = await anon.rpc<CommentListJson>(
        '/public/comments/loadComments',
        { page_key: pageKey, offset: 0 },
        { csrfToken: anonCsrf },
      )
      expect(visibleAnswer.status).toBe(200)
      const visible = await visibleAnswer.json()
      expect(visible.comments.map((c) => c.id)).toContain(commentId)

      const rerendered = await anon.get('/posts/e2e-comments')
      expect(await rerendered.text()).toContain(COMMENT_BODY_RENDERED)
    } finally {
      await admin.rpc('/admin/posts/delete', { id: String(created.post.id) }, { csrfToken })
    }
  })
})

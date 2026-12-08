import { e2eEnv } from '@kobato/pack/instance/client/e2e-env'
import { SuiteClient } from '@kobato/pack/instance/client/http'
import { describe, expect, it } from 'vitest'

const env = e2eEnv()

describe('admin posts (HTTP e2e)', () => {
  it('creates, renders, and deletes a post end to end', async () => {
    const admin = new SuiteClient(env.baseUrl, { timeoutMs: null })
    const { flow } = await admin.login({ email: env.adminEmail, password: env.adminPassword })
    expect(flow.type, `login answered ${flow.type}: ${flow.message ?? '(no message)'}`).toBe('redirect')
    const csrfToken = await admin.adminCsrf()
    const publicSite = new SuiteClient(env.publicBaseUrl, { timeoutMs: null })

    const createdAnswer = await admin.rpc<{ post: { id: string | number; slug: string } }>(
      '/admin/posts/upsertMeta',
      {
        title: 'E2E Hello',
        slug: 'e2e-hello',
        published: true,
        publishedAt: new Date().toISOString(),
      },
      { csrfToken },
    )
    expect(createdAnswer.status).toBe(200)
    const created = await createdAnswer.json()

    const publishedAnswer = await admin.rpc(
      '/admin/posts/publishLatest',
      {
        id: String(created.post.id),
        body: {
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
                children: [
                  {
                    type: 'extended-text',
                    version: 1,
                    detail: 0,
                    format: 0,
                    mode: 'normal',
                    style: '',
                    text: 'E2E Hello body.',
                  },
                ],
              },
            ],
          },
        },
      },
      { csrfToken },
    )
    expect(publishedAnswer.status).toBe(200)

    const detail = await publicSite.get('/posts/e2e-hello')
    expect(detail.status).toBe(200)
    expect(await detail.text()).toContain('E2E Hello')

    const removedAnswer = await admin.rpc('/admin/posts/delete', { id: String(created.post.id) }, { csrfToken })
    expect(removedAnswer.status).toBe(200)

    const gone = await publicSite.get('/posts/e2e-hello')
    expect(gone.status).not.toBe(200)
  })
})

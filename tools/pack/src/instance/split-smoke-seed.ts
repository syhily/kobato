import type { SeededPost } from '@kobato/pack/instance/split-smoke-context'

import { SuiteClient } from '@kobato/pack/instance/client/http'
import { SMOKE_COVER_DATA_URI } from '@kobato/pack/instance/split-smoke-fixtures'
import { randomBytes } from 'node:crypto'

export async function seedSmokePost(origin: string, email: string, password: string): Promise<SeededPost> {
  const client = new SuiteClient(origin)
  const login = await client.login({ email, password })
  if (login.res.status !== 200) {
    throw new Error(`account.auth.login returned ${login.res.status}`)
  }
  if (login.flow.type !== 'redirect') {
    throw new Error('account.auth.login did not answer the redirect flow result')
  }
  const adminCsrf = await client.bootstrapCsrf()
  const post: SeededPost = {
    id: '',
    slug: `split-smoke-${randomBytes(4).toString('hex')}`,
    title: 'Split Smoke Post',
    scopedSlug: `split-smoke-scoped-${randomBytes(4).toString('hex')}`,
    categorySlug: 'smoke-cat',
    tagSlug: 'smoke-tag',
  }
  const body = smokeLexicalBody()
  const upsert = await client.rpc<{ post?: { id?: unknown } }>(
    '/admin/posts/upsertMeta',
    {
      title: post.title,
      slug: post.slug,
      summary: 'Split smoke summary',
      cover: SMOKE_COVER_DATA_URI,
      published: true,
      publishedAt: new Date().toISOString(),
    },
    { csrfToken: adminCsrf },
  )
  if (upsert.status !== 200) {
    throw new Error(`upsertMeta returned ${upsert.status}`)
  }
  const upserted = await upsert.json()
  const created = upserted.post
  if (created === undefined || (typeof created.id !== 'string' && typeof created.id !== 'number')) {
    throw new Error('upsertMeta response carried no post id')
  }
  post.id = String(created.id)
  const publish = await client.rpc<{ status?: unknown }>(
    '/admin/posts/publishLatest',
    { id: post.id, body },
    { csrfToken: adminCsrf },
  )
  if (publish.status !== 200) {
    throw new Error(`publishLatest returned ${publish.status}`)
  }
  const published = await publish.json()
  if (published.status !== 'saved') {
    throw new Error('publishLatest did not save the published revision')
  }
  const categoryUpsert = await client.rpc<{ category?: { id?: unknown } }>(
    '/admin/categories/upsert',
    { name: 'Smoke Cat', slug: post.categorySlug, cover: SMOKE_COVER_DATA_URI, description: 'Smoke category' },
    { csrfToken: adminCsrf },
  )
  if (categoryUpsert.status !== 200) {
    throw new Error(`admin.categories.upsert returned ${categoryUpsert.status}`)
  }
  const categoryAnswer = await categoryUpsert.json()
  const category = categoryAnswer.category
  if (category === undefined || typeof category.id !== 'string') {
    throw new Error('admin.categories.upsert carried no category id')
  }
  const tagUpsert = await client.rpc(
    '/admin/tags/upsert',
    { name: 'Smoke Tag', slug: post.tagSlug },
    { csrfToken: adminCsrf },
  )
  if (tagUpsert.status !== 200) {
    throw new Error(`admin.tags.upsert returned ${tagUpsert.status}`)
  }
  const scoped = await client.rpc<{ post?: { id?: unknown } }>(
    '/admin/posts/upsertMeta',
    {
      title: 'Split Smoke Scoped Post',
      slug: post.scopedSlug,
      summary: 'Split smoke scoped summary',
      cover: SMOKE_COVER_DATA_URI,
      published: true,
      publishedAt: new Date().toISOString(),
      categoryId: Number(category.id),
      tags: ['Smoke Tag'],
    },
    { csrfToken: adminCsrf },
  )
  if (scoped.status !== 200) {
    throw new Error(`scoped upsertMeta returned ${scoped.status}`)
  }
  const scopedAnswer = await scoped.json()
  const scopedPost = scopedAnswer.post
  if (scopedPost === undefined || (typeof scopedPost.id !== 'string' && typeof scopedPost.id !== 'number')) {
    throw new Error('scoped upsertMeta carried no post id')
  }
  const scopedPublish = await client.rpc<{ status?: unknown }>(
    '/admin/posts/publishLatest',
    { id: String(scopedPost.id), body },
    { csrfToken: adminCsrf },
  )
  if (scopedPublish.status !== 200) {
    throw new Error(`scoped publishLatest returned ${scopedPublish.status}`)
  }
  return post
}

function smokeLexicalBody(): Record<string, unknown> {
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
          textFormat: 0,
          textStyle: '',
          children: [
            {
              type: 'extended-text',
              version: 1,
              detail: 0,
              format: 0,
              mode: 'normal',
              style: '',
              text: 'Split smoke body.',
            },
          ],
        },
      ],
    },
  }
}

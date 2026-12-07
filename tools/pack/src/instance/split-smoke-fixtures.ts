import type { SeededPost } from '@kobato/pack/instance/split-smoke-context'

import { rateLimitDefaults } from '@kobato/api/floor/settings/rate-limit-defaults'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { createJarFetch } from '@kobato/pack/instance/cookie-jar'
import { bootstrapCsrfToken } from '@kobato/pack/instance/split-smoke-probes'
import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export const SMOKE_FONT_HASH = 'c'.repeat(64)
export const SMOKE_FONT_BYTES = 'woff2-split-smoke-bytes-0123456789'
export const SMOKE_STORAGE_BYTES =
  'The quick brown fox jumps over the lazy dog — split smoke storage payload 0123456789.'
export const SMOKE_SVG_BODY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">${'<rect width="8" height="8" fill="#0366d6"/><rect width="7" height="7" x="0.5" y="0.5" fill="#f9826c"/>'.repeat(40)}</svg>`

const SMOKE_COVER_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

export function restrictResourceRateLimit(databasePath: string): void {
  const restrictive = { ...rateLimitDefaults, resource: { windowSeconds: 60, maxAttempts: 1 } }
  const db = new DatabaseSync(databasePath)
  try {
    db.prepare(
      `INSERT INTO "setting" ("scope", "data", "updated_at", "updated_by")
       VALUES ('blog.rateLimit', ?, ?, NULL)
       ON CONFLICT ("scope") DO UPDATE SET "data" = excluded."data"`,
    ).run(JSON.stringify(restrictive), Date.now())
  } finally {
    db.close()
  }
}

export function disableWebmentionReceive(databasePath: string): void {
  const db = new DatabaseSync(databasePath)
  try {
    db.prepare(
      `INSERT INTO "setting" ("scope", "data", "updated_at", "updated_by")
       VALUES ('blog.webmentions', ?, ?, NULL)
       ON CONFLICT ("scope") DO UPDATE SET "data" = excluded."data"`,
    ).run(JSON.stringify({ webmention: { receiveEnabled: false, displayOnPosts: true } }), Date.now())
  } finally {
    db.close()
  }
}

export async function seedSmokePost(origin: string, email: string, password: string): Promise<SeededPost> {
  const rpc = createJarFetch(origin)
  const bootstrap = await rpc.postRpc('/public/content/bootstrap')
  if (bootstrap.status !== 200) {
    throw new Error(`bootstrap returned ${bootstrap.status}`)
  }
  const bootEnvelope: unknown = await bootstrap.json()
  const csrfToken = bootstrapCsrfToken(bootEnvelope)
  if (csrfToken === null) {
    throw new Error('bootstrap carried no csrfToken')
  }
  const login = await rpc.postRpc(
    '/account/auth/login',
    { 'x-csrf-token': csrfToken },
    { email, password, redirectTo: '/admin' },
  )
  if (login.status !== 200) {
    throw new Error(`account.auth.login returned ${login.status}`)
  }
  const loginEnvelope: unknown = await login.json()
  if (!isRecord(loginEnvelope) || !isRecord(loginEnvelope.json) || loginEnvelope.json.type !== 'redirect') {
    throw new Error('account.auth.login did not answer the redirect flow result')
  }
  const reBootstrap = await rpc.postRpc('/public/content/bootstrap')
  if (reBootstrap.status !== 200) {
    throw new Error(`post-login bootstrap returned ${reBootstrap.status}`)
  }
  const reBootEnvelope: unknown = await reBootstrap.json()
  const adminCsrf = bootstrapCsrfToken(reBootEnvelope)
  if (adminCsrf === null) {
    throw new Error('post-login bootstrap carried no csrfToken')
  }
  const post: SeededPost = {
    id: '',
    slug: `split-smoke-${randomBytes(4).toString('hex')}`,
    title: 'Split Smoke Post',
    scopedSlug: `split-smoke-scoped-${randomBytes(4).toString('hex')}`,
    categorySlug: 'smoke-cat',
    tagSlug: 'smoke-tag',
  }
  const upsert = await rpc.postRpc(
    '/admin/posts/upsertMeta',
    { 'x-csrf-token': adminCsrf },
    {
      title: post.title,
      slug: post.slug,
      summary: 'Split smoke summary',
      cover: SMOKE_COVER_DATA_URI,
      published: true,
      publishedAt: new Date().toISOString(),
    },
  )
  if (upsert.status !== 200) {
    throw new Error(`upsertMeta returned ${upsert.status}`)
  }
  const envelope: unknown = await upsert.json()
  const created =
    isRecord(envelope) && isRecord(envelope.json) && isRecord(envelope.json.post) ? envelope.json.post : null
  if (created === null || (typeof created.id !== 'string' && typeof created.id !== 'number')) {
    throw new Error('upsertMeta response carried no post id')
  }
  post.id = String(created.id)
  const publish = await rpc.postRpc(
    '/admin/posts/publishLatest',
    { 'x-csrf-token': adminCsrf },
    { id: post.id, body: smokeLexicalBody() },
  )
  if (publish.status !== 200) {
    throw new Error(`publishLatest returned ${publish.status}`)
  }
  const publishEnvelope: unknown = await publish.json()
  if (!isRecord(publishEnvelope) || !isRecord(publishEnvelope.json) || publishEnvelope.json.status !== 'saved') {
    throw new Error('publishLatest did not save the published revision')
  }
  const categoryUpsert = await rpc.postRpc(
    '/admin/categories/upsert',
    { 'x-csrf-token': adminCsrf },
    { name: 'Smoke Cat', slug: post.categorySlug, cover: SMOKE_COVER_DATA_URI, description: 'Smoke category' },
  )
  if (categoryUpsert.status !== 200) {
    throw new Error(`admin.categories.upsert returned ${categoryUpsert.status}`)
  }
  const categoryEnvelope: unknown = await categoryUpsert.json()
  const category =
    isRecord(categoryEnvelope) && isRecord(categoryEnvelope.json) && isRecord(categoryEnvelope.json.category)
      ? categoryEnvelope.json.category
      : null
  if (category === null || typeof category.id !== 'string') {
    throw new Error('admin.categories.upsert carried no category id')
  }
  const tagUpsert = await rpc.postRpc(
    '/admin/tags/upsert',
    { 'x-csrf-token': adminCsrf },
    { name: 'Smoke Tag', slug: post.tagSlug },
  )
  if (tagUpsert.status !== 200) {
    throw new Error(`admin.tags.upsert returned ${tagUpsert.status}`)
  }
  const scoped = await rpc.postRpc(
    '/admin/posts/upsertMeta',
    { 'x-csrf-token': adminCsrf },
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
  )
  if (scoped.status !== 200) {
    throw new Error(`scoped upsertMeta returned ${scoped.status}`)
  }
  const scopedEnvelope: unknown = await scoped.json()
  const scopedPost =
    isRecord(scopedEnvelope) && isRecord(scopedEnvelope.json) && isRecord(scopedEnvelope.json.post)
      ? scopedEnvelope.json.post
      : null
  if (scopedPost === null || (typeof scopedPost.id !== 'string' && typeof scopedPost.id !== 'number')) {
    throw new Error('scoped upsertMeta carried no post id')
  }
  const scopedPublish = await rpc.postRpc(
    '/admin/posts/publishLatest',
    { 'x-csrf-token': adminCsrf },
    { id: String(scopedPost.id), body: smokeLexicalBody() },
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

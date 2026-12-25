import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'

import {
  contentBootstrapOutputSchema,
  contentCommentsByKeyOutputSchema,
  contentHomeOutputSchema,
} from '@kobato/api/contracts/public/content'
import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { isPublicMessageKey } from '@kobato/api/floor/i18n/catalog-scope'
import { kobatoInklingLabelsZhCN } from '@kobato/api/floor/i18n/inkling-labels/zh-CN'
import { kobatoInklingLabelsZhTW } from '@kobato/api/floor/i18n/inkling-labels/zh-TW'
import { observabilityDefaults } from '@kobato/api/floor/settings/sections/observability'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { page as pageTable } from '@kobato/db/sqlite/schema/page'
import { post as postTable } from '@kobato/db/sqlite/schema/post'
import { postTag } from '@kobato/db/sqlite/schema/post-tag'
import { category as categoryTable, tag as tagTable } from '@kobato/db/sqlite/schema/taxonomy'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { serverMessagesZhCN } from '@kobato/server/floor/i18n/messages/server/zh-CN'
import { weakEtag } from '@kobato/server/infra/http/etag'
import { clearRateLimits } from '@kobato/server/infra/rate-limit'
import { getBlogSettingsSnapshotSync } from '@kobato/server/infra/settings-holder'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { lexicalBodyWith, lexicalParagraph } from '@kobato/server/tests/utils/lexical'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { callRpc, parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import z from 'zod'

const uiMessagesEnUS = uiMessagesFor('en-US')
const uiMessagesZhCN = uiMessagesFor('zh-CN')

const rpcResultSchema2 = z.looseObject({ installState: verbatimStringSchema })
const rpcResultSchema5 = z.looseObject({ theme: z.union([verbatimStringSchema, z.null()]) })
const rpcResultSchema6 = z.looseObject({
  i18n: z.looseObject({
    locale: verbatimStringSchema,
    messages: z.record(z.string(), verbatimStringSchema),
    revision: verbatimStringSchema,
  }),
})
const rpcResultSchema7 = z.looseObject({
  i18n: z.looseObject({
    locale: verbatimStringSchema,
    messages: z.record(z.string(), verbatimStringSchema),
    inklingLabels: z.record(z.string(), verbatimStringSchema),
  }),
})
const rpcResultSchema8 = z.looseObject({
  i18n: z.looseObject({
    locale: verbatimStringSchema,
    inklingLabels: z.record(z.string(), verbatimStringSchema),
  }),
})
const rpcResultSchema9 = z.looseObject({
  i18n: z.looseObject({
    messages: z.record(z.string(), verbatimStringSchema),
    inklingLabels: z.optional(z.record(z.string(), verbatimStringSchema)),
  }),
})
const rpcResultSchema11 = z.looseObject({
  i18n: z.looseObject({ locale: verbatimStringSchema, messages: z.record(z.string(), verbatimStringSchema) }),
})
const rpcResultSchema13 = z.looseObject({ kind: verbatimStringSchema, to: verbatimStringSchema, status: z.number() })
const rpcResultSchema14 = z.looseObject({
  title: z.optional(verbatimStringSchema),
  resolvedPosts: z.array(z.looseObject({ slug: verbatimStringSchema })),
})
const rpcResultSchema15 = z.looseObject({
  rootPath: verbatimStringSchema,
  title: z.optional(verbatimStringSchema),
  resolvedPosts: z.array(z.looseObject({ slug: verbatimStringSchema })),
})
const rpcResultSchema16 = z.looseObject({
  code: verbatimStringSchema,
  status: z.optional(z.number()),
})
const rpcResultSchema17 = z.looseObject({
  post: z.looseObject({ title: verbatimStringSchema, permalink: verbatimStringSchema }),
  draftMarker: z.union([verbatimStringSchema, z.null()]),
  critical: z.looseObject({ commentKey: verbatimStringSchema }),
})
const rpcResultSchema18 = z.looseObject({ kind: verbatimStringSchema, etag: verbatimStringSchema })
const rpcResultSchema19 = z.looseObject({
  draftMarker: z.union([verbatimStringSchema, z.null()]),
  post: z.looseObject({ title: verbatimStringSchema }),
})
const rpcResultSchema20 = z.looseObject({ draftMarker: z.union([verbatimStringSchema, z.null()]) })
const rpcResultSchema21 = z.looseObject({ bodyHtml: verbatimStringSchema })
const rpcResultSchema22 = z.looseObject({
  page: z.looseObject({ permalink: verbatimStringSchema }),
  showFriends: z.boolean(),
  bodyHtml: verbatimStringSchema,
})
const rpcResultSchema23 = z.looseObject({ critical: z.looseObject({ commentKey: verbatimStringSchema }) })
const rpcResultSchema25 = z.looseObject({
  categories: z.array(z.looseObject({ name: verbatimStringSchema, slug: verbatimStringSchema })),
})
const rpcResultSchema26 = z.looseObject({
  resolvedPosts: z.array(z.looseObject({ slug: verbatimStringSchema })),
  listingNowIso: verbatimStringSchema,
})

const db = getTestDb()

function publicUiKeys(catalog: Record<string, string>): string[] {
  return Object.keys(catalog)
    .filter((key) => isPublicMessageKey(key))
    .sort()
}

beforeEach(async () => {
  await clearAllTables(db)
})

async function seedCategory(name: string, slug: string): Promise<number> {
  const rows = await db.insert(categoryTable).values({ name, slug, cover: '' }).returning({ id: categoryTable.id })
  return rows[0].id
}

async function seedTag(name: string, slug: string): Promise<number> {
  const rows = await db.insert(tagTable).values({ name, slug }).returning({ id: tagTable.id })
  return rows[0].id
}

const publishedBody: LexicalEditorState = lexicalBodyWith([lexicalParagraph('Published body.')])

async function seedPost(
  opts: Partial<typeof postTable.$inferInsert> & { body?: LexicalEditorState } = {},
): Promise<number> {
  const { body, ...meta } = opts
  const rows = await db
    .insert(postTable)
    .values({
      slug: meta.slug ?? `post-${Math.random().toString(36).slice(2)}`,
      title: meta.title ?? 'Untitled react notes',
      summary: 'react summary',
      published: meta.published ?? true,
      publishedAt: meta.publishedAt ?? new Date('2024-01-01'),
      firstPublishedAt: meta.firstPublishedAt ?? new Date('2024-01-01'),
      visible: meta.visible ?? true,
      ...meta,
    })
    .returning({ id: postTable.id })
  const postId = rows[0].id
  const revisions = await db
    .insert(contentTable)
    .values({ type: 'post', ownerId: postId, revisionNo: 1, status: 'published', body: body ?? lexicalBodyWith([]) })
    .returning({ id: contentTable.id })
  await db.update(postTable).set({ publishedRevisionId: revisions[0].id }).where(eq(postTable.id, postId))
  return postId
}

async function seedDraftPost(slug: string, title: string, authorId: number | null = null): Promise<number> {
  const rows = await db
    .insert(postTable)
    .values({ slug, title, published: false, visible: false, publishedRevisionId: null, authorId })
    .returning({ id: postTable.id })
  const postId = rows[0].id
  await db
    .insert(contentTable)
    .values({ type: 'post', ownerId: postId, revisionNo: 1, status: 'draft', body: publishedBody })
  return postId
}

async function seedPage(
  opts: Partial<typeof pageTable.$inferInsert> & { body?: LexicalEditorState; draftBody?: LexicalEditorState } = {},
): Promise<number> {
  const { body, draftBody, ...meta } = opts
  const rows = await db
    .insert(pageTable)
    .values({
      slug: meta.slug ?? `page-${Math.random().toString(36).slice(2)}`,
      title: meta.title ?? 'Untitled',
      published: meta.published ?? true,
      publishedAt: meta.publishedAt ?? new Date('2024-01-01'),
      firstPublishedAt: meta.firstPublishedAt ?? new Date('2024-01-01'),
      ...meta,
    })
    .returning({ id: pageTable.id })
  const pageId = rows[0].id
  if (meta.published ?? true) {
    const revisions = await db
      .insert(contentTable)
      .values({ type: 'page', ownerId: pageId, revisionNo: 1, status: 'published', body: body ?? lexicalBodyWith([]) })
      .returning({ id: contentTable.id })
    await db.update(pageTable).set({ publishedRevisionId: revisions[0].id }).where(eq(pageTable.id, pageId))
  }
  if (draftBody !== undefined) {
    await db.insert(contentTable).values({
      type: 'page',
      ownerId: pageId,
      revisionNo: (meta.published ?? true) ? 2 : 1,
      status: 'draft',
      body: draftBody,
    })
  }
  return pageId
}

function seedSingleAttemptResourceBucket() {
  setBlogSettingsBundleForTests({
    ...TEST_BLOG_SETTINGS_BUNDLE,
    rateLimit: { ...TEST_BLOG_SETTINGS_BUNDLE.rateLimit!, resource: { windowSeconds: 60, maxAttempts: 1 } },
  })
}

describe('content.bootstrap', () => {
  it('returns the root data segment (identity, redacted bundle, fonts, csrf token)', async () => {
    const res = await callRpc(
      '/public/content/bootstrap',
      undefined,
      makePublicCtx({ db, csrfToken: 'test-csrf-token' }),
    )
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, contentBootstrapOutputSchema)

    expect(json.admin).toBe(false)
    expect(json.currentUser).toBeNull()
    expect(json.blogSettings?.siteIdentity?.title).toBe('且听书吟')
    expect(json.fonts).toEqual({ global: [], post: [], code: [] })
    expect(json.csrfToken).toBe('test-csrf-token')
    expect(json.rum).toBeNull()
    expect(json.installState).toBe('noAdmin')
  })

  it('reports installState installed once an admin exists', async () => {
    await db.insert(userTable).values({
      name: 'Admin',
      email: 'admin@example.com',
      password: 'not-a-real-hash',
      role: 'admin',
    })
    const res = await callRpc(
      '/public/content/bootstrap',
      undefined,
      makePublicCtx({ db, csrfToken: 'test-csrf-token' }),
    )
    const json = await parseRpcJson(res, rpcResultSchema2)

    expect(json.installState).toBe('installed')
  })

  it('carries the active frontend RUM bootstrap and null when the gate is inactive', async () => {
    const gateToken = {}
    const { activateFrontendGate, resetFrontendGate } = await import('@kobato/server/infra/trace/frontend-gate')
    const bootstrap = {
      applicationId: 'kobato-web',
      service: 'kobato',
      environment: 'production' as const,
      sessionSampleRate: 50,
      clientIdentity: 'forward' as const,
    }
    activateFrontendGate(gateToken, bootstrap, {
      endpoint: 'https://obs.example.com',
      organization: 'my-site',
      clientToken: 'relay-token',
      clientIdentity: 'forward',
    })
    try {
      const res = await callRpc(
        '/public/content/bootstrap',
        undefined,
        makePublicCtx({ db, csrfToken: 'test-csrf-token' }),
      )
      const json = await parseRpcJson(res, contentBootstrapOutputSchema)
      expect(json.rum).toEqual(bootstrap)
      expect(JSON.stringify(json.rum)).not.toContain('relay-token')
    } finally {
      resetFrontendGate()
    }
  })

  it('never ships the admin-only observability section to a document payload', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      observability: {
        observability: {
          ...observabilityDefaults.observability,
          endpoint: 'https://obs.example.com',
          organization: 'my-site',
          username: 'admin@example.com',
          password: 'secret',
          verifiedFingerprint: 'a'.repeat(64),
          provisionedFingerprint: 'b'.repeat(64),
          rumClientToken: 'rum-token',
        },
      },
    })
    const res = await callRpc(
      '/public/content/bootstrap',
      undefined,
      makePublicCtx({ db, csrfToken: 'test-csrf-token' }),
    )
    const json = await parseRpcJson(res, contentBootstrapOutputSchema)

    expect(json.blogSettings).not.toBeNull()
    expect(json.blogSettings?.observability).toBeNull()
    const serialized = JSON.stringify(json.blogSettings)
    expect(serialized).not.toContain('obs.example.com')
    expect(serialized).not.toContain('provisionedFingerprint')
    expect(serialized).not.toContain('rum-token')
  })

  it('parses the theme cookie inside the procedure (dark / light)', async () => {
    const dark = await callRpc(
      '/public/content/bootstrap',
      undefined,
      makePublicCtx({ db, csrfToken: 'test-csrf-token', cookie: 'kobato-blog-theme=dark' }),
    )
    const awaited1 = await parseRpcJson(dark, rpcResultSchema5)
    expect(awaited1.theme).toBe('dark')

    const light = await callRpc(
      '/public/content/bootstrap',
      undefined,
      makePublicCtx({ db, csrfToken: 'test-csrf-token', cookie: 'other=1; kobato-blog-theme=light' }),
    )
    const awaited2 = await parseRpcJson(light, rpcResultSchema5)
    expect(awaited2.theme).toBe('light')
  })

  it('ships exactly the public namespace allowlist and the settings revision for a public document', async () => {
    const res = await callRpc(
      '/public/content/bootstrap',
      undefined,
      makePublicCtx({ db, csrfToken: 'test-csrf-token' }),
    )
    const json = await parseRpcJson(res, rpcResultSchema6)

    expect(json.i18n.locale).toBe('zh-CN')
    expect(json.i18n.messages['common.action.save']).toBe('保存')
    expect(json.i18n.messages['admin.settings.general.title']).toBeUndefined()
    expect(json.i18n.messages['backup.error.notFound']).toBeUndefined()
    expect(json.i18n.messages['storage.error.invalidPath']).toBeUndefined()
    expect(
      Object.keys(json.i18n.messages).filter((key) => key.startsWith('admin.') && !key.startsWith('admin.toast.')),
    ).toEqual([])
    expect(Object.keys(json.i18n.messages).sort()).toEqual(publicUiKeys(uiMessagesZhCN))
    for (const key of Object.keys(serverMessagesZhCN)) {
      expect(Object.hasOwn(json.i18n.messages, key)).toBe(false)
    }
    expect(json.i18n.revision).toBe(getBlogSettingsSnapshotSync().revision)
  })

  it('ships the full catalog and the active locale Inkling labels to a workspace-scoped signed-in call', async () => {
    for (const path of ['/admin/settings', '/editor/post/new']) {
      const res = await callRpc(
        '/public/content/bootstrap',
        { scope: 'workspace' },
        makeAuthedCtx({ db, csrfToken: 'test-csrf-token', url: `http://localhost${path}` }),
      )
      const json = await parseRpcJson(res, rpcResultSchema7)

      expect(Object.keys(json.i18n.messages).sort(), path).toEqual(Object.keys(uiMessagesZhCN).sort())
      expect(json.i18n.messages['meta.title.admin.dashboard'], path).toBe('欢迎')
      expect(json.i18n.messages['backup.error.notFound'], path).toBeDefined()
      expect(json.i18n.inklingLabels, path).toEqual(kobatoInklingLabelsZhCN)
      expect(json.i18n.inklingLabels['placeholder.editor'], path).toBe('开始撰写内容…')
      expect(json.i18n.inklingLabels['menu.host.solution.label'], path).toBe('解答块')
      expect(JSON.stringify(json.i18n.inklingLabels), path).not.toContain('程式碼區塊')
      expect(JSON.stringify(json.i18n.inklingLabels), path).not.toContain('「開始撰寫內容」')
    }

    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, locale: 'zh-TW' },
    })
    const localized = await callRpc(
      '/public/content/bootstrap',
      { scope: 'workspace' },
      makeAuthedCtx({ db, csrfToken: 'test-csrf-token', url: 'http://localhost/admin/settings' }),
    )
    const localizedJson = await parseRpcJson(localized, rpcResultSchema8)
    expect(localizedJson.i18n.locale).toBe('zh-TW')
    expect(localizedJson.i18n.inklingLabels).toEqual(kobatoInklingLabelsZhTW)
    expect(JSON.stringify(localizedJson.i18n.inklingLabels)).not.toContain('开始撰写内容…')
  })

  it('keeps the auth/setup pages on the caller-selected catalog and never carries an editor label table anonymously', async () => {
    for (const path of ['/admin/signin', '/admin/setup']) {
      const res = await callRpc(
        '/public/content/bootstrap',
        undefined,
        makePublicCtx({ db, csrfToken: 'test-csrf-token', url: `http://localhost${path}` }),
      )
      const json = await parseRpcJson(res, rpcResultSchema9)

      expect(Object.keys(json.i18n.messages).sort(), path).toEqual(publicUiKeys(uiMessagesZhCN))
      expect(json.i18n.messages['auth.setup.intro'], path).toBeDefined()
      expect(json.i18n, path).not.toHaveProperty('inklingLabels')

      const scoped = await callRpc(
        '/public/content/bootstrap',
        { scope: 'workspace' },
        makePublicCtx({ db, csrfToken: 'test-csrf-token', url: `http://localhost${path}` }),
      )
      const scopedJson = await parseRpcJson(scoped, rpcResultSchema9)

      expect(Object.keys(scopedJson.i18n.messages).sort(), path).toEqual(Object.keys(uiMessagesZhCN).sort())
      expect(scopedJson.i18n, path).not.toHaveProperty('inklingLabels')
    }
  })

  it('public documents never carry an Inkling label table', async () => {
    const res = await callRpc(
      '/public/content/bootstrap',
      undefined,
      makePublicCtx({ db, csrfToken: 'test-csrf-token' }),
    )
    const json = await parseRpcJson(res, contentBootstrapOutputSchema)

    expect(json.i18n).not.toHaveProperty('inklingLabels')
    expect(JSON.stringify(json.i18n)).not.toContain('开始撰写内容…')
  })

  it('follows the configured locale, and defaults pre-install', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, locale: 'en-US' },
    })
    const localized = await callRpc(
      '/public/content/bootstrap',
      undefined,
      makePublicCtx({ db, csrfToken: 'test-csrf-token' }),
    )
    const localizedJson = await parseRpcJson(localized, rpcResultSchema11)
    expect(localizedJson.i18n.locale).toBe('en-US')
    expect(Object.keys(localizedJson.i18n.messages).sort()).toEqual(publicUiKeys(uiMessagesEnUS))
    expect(localizedJson.i18n.messages['common.action.save']).toBe('Save')

    setBlogSettingsBundleForTests(null)
    const preinstall = await callRpc(
      '/public/content/bootstrap',
      undefined,
      makePublicCtx({ db, csrfToken: 'test-csrf-token' }),
    )
    const preinstallJson = await parseRpcJson(preinstall, rpcResultSchema11)
    expect(preinstallJson.i18n.locale).toBe('zh-CN')
    expect(Object.keys(preinstallJson.i18n.messages).sort()).toEqual(publicUiKeys(uiMessagesZhCN))
  })

  it('answers a null theme when the cookie is absent or invalid', async () => {
    const absent = await callRpc(
      '/public/content/bootstrap',
      undefined,
      makePublicCtx({ db, csrfToken: 'test-csrf-token' }),
    )
    const awaited3 = await parseRpcJson(absent, rpcResultSchema5)
    expect(awaited3.theme).toBeNull()

    const invalid = await callRpc(
      '/public/content/bootstrap',
      undefined,
      makePublicCtx({ db, csrfToken: 'test-csrf-token', cookie: 'kobato-blog-theme=neon' }),
    )
    const awaited4 = await parseRpcJson(invalid, rpcResultSchema5)
    expect(awaited4.theme).toBeNull()
  })
})

describe('content.home', () => {
  it('returns the ok listing payload', async () => {
    for (let i = 0; i < 10; i++) {
      await seedPost({ slug: `post-${i}`, publishedAt: new Date(Date.UTC(2024, 0, i + 1)) })
    }

    const res = await callRpc('/public/content/home', {}, makePublicCtx({ db }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, contentHomeOutputSchema)

    expect(res.headers.get('ETag')).toMatch(/^W\/"[0-9a-f]{16}"$/)
    expect('pageNum' in json && json.pageNum).toBe(1)
    expect('totalPage' in json && json.totalPage).toBe(2)
    expect('resolvedPosts' in json ? json.resolvedPosts : []).toHaveLength(6)
  })

  it('answers the overflow redirect as a union member (302 to the last page)', async () => {
    for (let i = 0; i < 10; i++) {
      await seedPost({ slug: `post-${i}`, publishedAt: new Date(Date.UTC(2024, 0, i + 1)) })
    }

    const res = await callRpc('/public/content/home', { num: '9999' }, makePublicCtx({ db }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema13)

    expect(json).toEqual({ kind: 'redirect', to: '/page/2', status: 302 })
  })

  it('collapses /page/1 to the canonical root as a redirect union member', async () => {
    const res = await callRpc('/public/content/home', { num: '1' }, makePublicCtx({ db }))
    const json = await parseRpcJson(res, rpcResultSchema13)

    expect(json).toEqual({ kind: 'redirect', to: '/', status: 302 })
  })
})

describe('content.posts.list', () => {
  it('returns the tag-scoped listing', async () => {
    const tagId = await seedTag('typescript', 'typescript')
    const postId = await seedPost({ slug: 'tagged-post' })
    await db.insert(postTag).values({ postId, tagId })

    const res = await callRpc(
      '/public/content/posts/list',
      { scope: { type: 'tag', slug: 'typescript' } },
      makePublicCtx({ db }),
    )
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema14)

    expect(json.title).toBe('typescript')
    expect(json.resolvedPosts.map((p) => p.slug)).toContain('tagged-post')
  })

  it('returns the category-scoped listing', async () => {
    const categoryId = await seedCategory('general', 'general')
    await seedPost({ slug: 'categorized-post', categoryId })

    const res = await callRpc(
      '/public/content/posts/list',
      { scope: { type: 'category', slug: 'general' } },
      makePublicCtx({ db }),
    )
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema15)

    expect(json.rootPath).toBe('/cats/general')
    expect(json.title).toBe('general')
    expect(json.resolvedPosts.map((p) => p.slug)).toContain('categorized-post')
  })

  it('answers the category overflow redirect as a union member', async () => {
    const categoryId = await seedCategory('general', 'general')
    for (let i = 0; i < 10; i++) {
      await seedPost({ slug: `post-${i}`, categoryId, publishedAt: new Date(Date.UTC(2024, 0, i + 1)) })
    }

    const res = await callRpc(
      '/public/content/posts/list',
      { scope: { type: 'category', slug: 'general' }, num: '9999' },
      makePublicCtx({ db }),
    )
    const json = await parseRpcJson(res, rpcResultSchema13)

    expect(json).toEqual({ kind: 'redirect', to: '/cats/general/page/2', status: 302 })
  })

  it('answers NOT_FOUND for an unknown taxonomy slug', async () => {
    const res = await callRpc(
      '/public/content/posts/list',
      { scope: { type: 'tag', slug: 'missing' } },
      makePublicCtx({ db }),
    )
    expect(res.status).toBe(404)
    const json = await parseRpcJson(res, rpcResultSchema16)
    expect(json.code).toBe('NOT_FOUND')
  })
})

describe('content.posts.bySlug', () => {
  it('returns the ok payload and stamps the weak ETag', async () => {
    await seedPost({ slug: 'hello', title: 'Hello', publishedAt: new Date('2024-01-01') })

    const res = await callRpc('/public/content/posts/bySlug', { slug: 'hello' }, makePublicCtx({ db }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema17)

    expect(res.headers.get('ETag')).toMatch(/^W\/"[0-9a-f]{16}"$/)
    expect(json.post.title).toBe('Hello')
    expect(json.post.permalink).toBe('/posts/hello')
    expect(json.draftMarker).toBeNull()
    expect(typeof json.critical.commentKey).toBe('string')
  })

  it('answers not-modified when the carried If-None-Match matches the full-payload ETag', async () => {
    await seedPost({ slug: 'hello', publishedAt: new Date('2024-01-01') })
    const first = await callRpc('/public/content/posts/bySlug', { slug: 'hello' }, makePublicCtx({ db }))
    const etag = first.headers.get('ETag')!
    expect(etag).toBeTruthy()

    const res = await callRpc(
      '/public/content/posts/bySlug',
      { slug: 'hello', ifNoneMatch: etag },
      makePublicCtx({ db }),
    )
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema18)

    expect(json).toEqual({ kind: 'not-modified', etag })
  })

  it('answers the canonical 301 for an alias slug', async () => {
    await seedPost({ slug: 'hello', alias: ['hello-old'] })

    const res = await callRpc('/public/content/posts/bySlug', { slug: 'hello-old' }, makePublicCtx({ db }))
    const json = await parseRpcJson(res, rpcResultSchema13)

    expect(json).toEqual({ kind: 'redirect', to: '/posts/hello', status: 301 })
  })

  it('answers NOT_FOUND for an unknown slug', async () => {
    const res = await callRpc('/public/content/posts/bySlug', { slug: 'missing' }, makePublicCtx({ db }))
    expect(res.status).toBe(404)
    const json = await parseRpcJson(res, rpcResultSchema16)
    expect(json.code).toBe('NOT_FOUND')
  })

  it('gates the draft preview by role and ownership: anonymous 404s, the author sees their draft', async () => {
    await seedDraftPost('secret', 'Secret', 1)

    const anonymous = await callRpc('/public/content/posts/bySlug', { slug: 'secret' }, makePublicCtx({ db }))
    expect(anonymous.status).toBe(404)

    const author = await callRpc(
      '/public/content/posts/bySlug',
      { slug: 'secret' },
      makeAuthedCtx({ role: 'author', db }),
    )
    expect(author.status).toBe(200)
    const json = await parseRpcJson(author, rpcResultSchema19)
    expect(author.headers.get('ETag')).toBeNull()
    expect(json.draftMarker).toBe('draft')
    expect(json.post.title).toBe('Secret')
  })

  it('never 304s a draft preview against the stale published ETag (unpublish keeps published_at)', async () => {
    const rows = await db
      .insert(postTable)
      .values({
        slug: 'ghost',
        title: 'Ghost',
        published: false,
        visible: false,
        publishedRevisionId: null,
        authorId: 1,
        publishedAt: new Date('2024-01-01'),
      })
      .returning({ id: postTable.id })
    const postId = rows[0].id
    await db
      .insert(contentTable)
      .values({ type: 'post', ownerId: postId, revisionNo: 1, status: 'draft', body: publishedBody })

    const cachedPublishedEtag = weakEtag(['post', String(postId), new Date('2024-01-01')])
    const res = await callRpc(
      '/public/content/posts/bySlug',
      { slug: 'ghost', ifNoneMatch: cachedPublishedEtag },
      makeAuthedCtx({ role: 'author', db }),
    )
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema20)
    expect(json.draftMarker).toBe('draft')
  })

  it('never 304s a first-draft preview (constant etag over null published_at)', async () => {
    const postId = await seedDraftPost('fresh', 'Fresh', 1)
    const firstPreviewEtag = weakEtag(['post', String(postId), undefined])

    const res = await callRpc(
      '/public/content/posts/bySlug',
      { slug: 'fresh', ifNoneMatch: firstPreviewEtag },
      makeAuthedCtx({ role: 'author', db }),
    )
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema20)
    expect(json.draftMarker).toBe('draft')
  })

  it('serves the saved body_html projection raw — sanitization is the render boundary', async () => {
    const raw = '<p>raw <strong>body</strong></p><form action="https://evil.example"><button>x</button></form>'
    await seedPost({ slug: 'raw-body', publishedAt: new Date('2024-01-01') })
    await db.update(contentTable).set({ bodyHtml: raw })

    const res = await callRpc('/public/content/posts/bySlug', { slug: 'raw-body' }, makePublicCtx({ db }))
    const json = await parseRpcJson(res, rpcResultSchema21)

    expect(json.bodyHtml).toBe(raw)
  })

  it('404s an author previewing another author’s draft', async () => {
    await seedDraftPost('secret', 'Secret', 1)

    const other = await callRpc(
      '/public/content/posts/bySlug',
      { slug: 'secret' },
      makeAuthedCtx({ role: 'author', userId: '2', db }),
    )
    expect(other.status).toBe(404)
    const awaited5 = await parseRpcJson(other, rpcResultSchema16)
    expect(awaited5.code).toBe('NOT_FOUND')
  })

  it('lets an admin preview any author’s draft', async () => {
    await seedDraftPost('secret', 'Secret', 2)

    const admin = await callRpc(
      '/public/content/posts/bySlug',
      { slug: 'secret' },
      makeAuthedCtx({ role: 'admin', userId: '1', db }),
    )
    expect(admin.status).toBe(200)
    const json = await parseRpcJson(admin, rpcResultSchema20)
    expect(json.draftMarker).toBe('draft')
  })
})

describe('content.pages.bySlug', () => {
  it('returns the ok payload (bodyHtml resolved inside the procedure)', async () => {
    await seedPage({ slug: 'about', title: 'About', publishedAt: new Date('2024-01-01') })

    const res = await callRpc('/public/content/pages/bySlug', { slug: 'about' }, makePublicCtx({ db }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema22)

    expect(res.headers.get('ETag')).toMatch(/^W\/"[0-9a-f]{16}"$/)
    expect(json.page.permalink).toBe('/about')
    expect(json.showFriends).toBe(false)
    expect(json.bodyHtml).toBe('')
  })

  it('answers not-modified when the carried If-None-Match matches the full-payload ETag', async () => {
    await seedPage({ slug: 'about', publishedAt: new Date('2024-01-01') })
    const first = await callRpc('/public/content/pages/bySlug', { slug: 'about' }, makePublicCtx({ db }))
    const etag = first.headers.get('ETag')!
    expect(etag).toBeTruthy()

    const res = await callRpc(
      '/public/content/pages/bySlug',
      { slug: 'about', ifNoneMatch: etag },
      makePublicCtx({ db }),
    )
    const json = await parseRpcJson(res, rpcResultSchema18)

    expect(json).toEqual({ kind: 'not-modified', etag })
  })

  it('301-redirects when the slug belongs to a live post', async () => {
    await seedPost({ slug: 'hello' })

    const res = await callRpc('/public/content/pages/bySlug', { slug: 'hello' }, makePublicCtx({ db }))
    const json = await parseRpcJson(res, rpcResultSchema13)

    expect(json).toEqual({ kind: 'redirect', to: '/posts/hello', status: 301 })
  })

  it('gates the draft preview by role: anonymous 404s on an unpublished page, admins see the draft', async () => {
    await seedPage({ slug: 'new-page', title: 'New Page Draft', published: false, draftBody: publishedBody })

    const anonymous = await callRpc('/public/content/pages/bySlug', { slug: 'new-page' }, makePublicCtx({ db }))
    expect(anonymous.status).toBe(404)

    const admin = await callRpc(
      '/public/content/pages/bySlug',
      { slug: 'new-page' },
      makeAuthedCtx({ role: 'admin', db }),
    )
    expect(admin.status).toBe(200)
    const json = await parseRpcJson(admin, rpcResultSchema20)
    expect(json.draftMarker).toBe('draft')
  })

  it('never carries a public ETag on an admin draft preview (etag: null)', async () => {
    await seedPage({ slug: 'about', title: 'About', publishedAt: new Date('2024-01-01'), draftBody: publishedBody })

    const res = await callRpc(
      '/public/content/pages/bySlug',
      { slug: 'about', draft: true },
      makeAuthedCtx({ role: 'admin', db }),
    )
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema20)

    expect(json.draftMarker).toBe('unpublished-draft')
    expect(res.headers.get('ETag')).toBeNull()
  })

  it('skips the published ETag on draft previews (ok even on a matching tag)', async () => {
    await seedPage({
      slug: 'about',
      title: 'About',
      publishedAt: new Date('2024-01-01'),
      draftBody: publishedBody,
    })
    const first = await callRpc('/public/content/pages/bySlug', { slug: 'about' }, makePublicCtx({ db }))
    const etag6 = first.headers.get('ETag')!
    expect(etag6).toBeTruthy()
    const publishedEtag = etag6

    const res = await callRpc(
      '/public/content/pages/bySlug',
      { slug: 'about', draft: true, ifNoneMatch: publishedEtag },
      makeAuthedCtx({ role: 'admin', db }),
    )
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema20)

    expect(json.draftMarker).toBe('unpublished-draft')
    expect(res.headers.get('ETag')).toBeNull()
  })
})

describe('content.comments.byKey', () => {
  it('resolves the metric page_key from the detail critical', async () => {
    await seedPost({ slug: 'hello' })
    const detailRes = await callRpc('/public/content/posts/bySlug', { slug: 'hello' }, makePublicCtx({ db }))
    const detail = await parseRpcJson(detailRes, rpcResultSchema23)

    const res = await callRpc(
      '/public/content/comments/byKey',
      { pageKey: detail.critical.commentKey },
      makePublicCtx({ db }),
    )
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, contentCommentsByKeyOutputSchema)
    expect(json.commentData?.count ?? 0).toBe(0)
    expect(json.commentItems).toEqual([])
  })

  it('answers NOT_FOUND for an unknown page_key', async () => {
    const res = await callRpc('/public/content/comments/byKey', { pageKey: 'missing-key' }, makePublicCtx({ db }))
    expect(res.status).toBe(404)
    const json = await parseRpcJson(res, rpcResultSchema16)
    expect(json.code).toBe('NOT_FOUND')
  })
})

describe('content.search', () => {
  it('answers the empty-keyword bounce as a redirect union member (302 to /)', async () => {
    const res = await callRpc('/public/content/search', { keyword: '   ' }, makePublicCtx({ db }))
    const json = await parseRpcJson(res, rpcResultSchema13)

    expect(json).toEqual({ kind: 'redirect', to: '/', status: 302 })
  })

  it('returns the ok listing for a real query', async () => {
    await seedPost({ slug: 'react-post' })

    const res = await callRpc('/public/content/search', { keyword: 'react' }, makePublicCtx({ db }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema14)

    expect(json.title).toContain('react')
    expect(json.resolvedPosts.map((p) => p.slug)).toContain('react-post')
  })

  it('answers the overflow redirect as a union member (302 to the last page)', async () => {
    for (let i = 0; i < 10; i++) {
      await seedPost({ slug: `react-${i}` })
    }

    const res = await callRpc('/public/content/search', { keyword: 'react', num: '9999' }, makePublicCtx({ db }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema13)

    expect(json).toEqual({ kind: 'redirect', to: '/search/react/page/2', status: 302 })
  })

  it('answers a numbered page with zero results as a redirect union member (302 to /)', async () => {
    const res = await callRpc('/public/content/search', { keyword: 'react', num: '2' }, makePublicCtx({ db }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema13)

    expect(json).toEqual({ kind: 'redirect', to: '/', status: 302 })
  })

  it('rejects a keyword over the contract cap before any scan', async () => {
    const res = await callRpc('/public/content/search', { keyword: 'x'.repeat(201) }, makePublicCtx({ db }))
    expect(res.status).toBe(400)
  })

  it('throttles through the shared resource bucket', async () => {
    clearRateLimits()
    seedSingleAttemptResourceBucket()

    const awaited7 = await callRpc('/public/content/search', { keyword: 'react' }, makePublicCtx({ db }))
    expect(awaited7.status).toBe(200)
    const throttled = await callRpc('/public/content/search', { keyword: 'react' }, makePublicCtx({ db }))
    expect(throttled.status).toBe(429)
    await expect(throttled.text()).resolves.toContain('TOO_MANY_REQUESTS')
  })
})

describe('content.categories.list', () => {
  it('returns every category', async () => {
    await seedCategory('general', 'general')

    const res = await callRpc('/public/content/categories/list', {}, makePublicCtx({ db }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema25)

    expect(json.categories.map((c) => c.slug)).toContain('general')
  })
})

describe('content.archives', () => {
  it('returns every live post (hidden included, scheduled excluded)', async () => {
    await seedPost({
      slug: 'visible-post',
      publishedAt: new Date('2024-01-02'),
      firstPublishedAt: new Date('2024-01-02'),
    })
    await seedPost({
      slug: 'hidden-post',
      visible: false,
      publishedAt: new Date('2024-01-01'),
      firstPublishedAt: new Date('2024-01-01'),
    })
    await seedPost({
      slug: 'scheduled-post',
      publishedAt: new Date('2099-01-01'),
      firstPublishedAt: new Date('2024-01-03'),
    })

    const res = await callRpc('/public/content/archives', {}, makePublicCtx({ db }))
    expect(res.status).toBe(200)
    const json = await parseRpcJson(res, rpcResultSchema26)

    expect(json.resolvedPosts.map((p) => p.slug)).toEqual(['visible-post', 'hidden-post'])
    expect(json.listingNowIso).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('throttles the 10k-post fan-out through the shared resource bucket', async () => {
    clearRateLimits()
    seedSingleAttemptResourceBucket()

    const awaited8 = await callRpc('/public/content/archives', {}, makePublicCtx({ db }))
    expect(awaited8.status).toBe(200)
    const throttled = await callRpc('/public/content/archives', {}, makePublicCtx({ db }))
    expect(throttled.status).toBe(429)
    await expect(throttled.text()).resolves.toContain('TOO_MANY_REQUESTS')
  })
})

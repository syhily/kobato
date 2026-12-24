import type { ContentPageBySlugOutput, ContentPostBySlugOutput } from '@kobato/api/contracts/public/content'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { AppLocalization } from '@kobato/server/floor/settings/app-localization'

import { contentPageBySlugOutputSchema, contentPostBySlugOutputSchema } from '@kobato/api/contracts/public/content'
import { contentNotModifiedSignalSchema } from '@kobato/api/floor/catalog/content-signals'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { updateCommentBodyAndContent } from '@kobato/db/sqlite/operations/engagement/comment-mutate'
import { comment as commentTable } from '@kobato/db/sqlite/schema/comment'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { metric as metricTable } from '@kobato/db/sqlite/schema/metric'
import { page as pageTable } from '@kobato/db/sqlite/schema/page'
import { post as postTable } from '@kobato/db/sqlite/schema/post'
import { postTag } from '@kobato/db/sqlite/schema/post-tag'
import { tag as tagTable } from '@kobato/db/sqlite/schema/taxonomy'
import { user as userTable } from '@kobato/db/sqlite/schema/user'
import { representationRevisionsFor } from '@kobato/server/floor/settings/representation-scopes'
import { resetRpcCacheStore } from '@kobato/server/infra/cache/rpc-store'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { lexicalBodyWith, lexicalParagraph } from '@kobato/server/tests/utils/lexical'
import { makeAuthedCtx, makePublicCtx } from '@kobato/server/tests/utils/mock-ctx'
import { callRpc, parseRpcJson } from '@kobato/server/tests/utils/rpc-call'
import { and, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const draftMarkerBodySchema = z.looseObject({ draftMarker: z.string().trim() })

const db = getTestDb()

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-08T04:00:00.000Z'))
  await clearAllTables(db)
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
})

afterEach(() => {
  vi.useRealTimers()
})

function sidebarBundle(counts: {
  recentPosts: number
  randomTags: number
  recentComments?: number
}): BlogSettingsBundle {
  const sidebar = TEST_BLOG_SETTINGS_BUNDLE.sidebar!
  return {
    ...TEST_BLOG_SETTINGS_BUNDLE,
    sidebar: {
      sidebar: {
        ...sidebar.sidebar,
        widgets: sidebar.sidebar.widgets.map((widget) => {
          if (widget.type === 'recentPosts' || widget.type === 'randomTags') {
            return Object.assign({}, widget, { count: counts[widget.type] })
          }
          if (widget.type === 'recentComments' && counts.recentComments !== undefined) {
            return Object.assign({}, widget, { count: counts.recentComments })
          }
          return widget
        }),
      },
    },
  }
}

const body: LexicalEditorState = lexicalBodyWith([lexicalParagraph('Body.')])

const LOCALIZATION: AppLocalization = {
  locale: 'zh-CN',
  timeZone: 'Asia/Shanghai',
  timeFormat: 'yyyy-MM-dd',
  revision: 'test-boot:0000000001',
  revisions: representationRevisionsFor(TEST_BLOG_SETTINGS_BUNDLE),
}

async function seedPost(slug: string): Promise<number> {
  const rows = await db
    .insert(postTable)
    .values({
      slug,
      title: 'Etag post',
      summary: 'summary',
      published: true,
      visible: true,
      publishedAt: new Date('2024-01-01T00:00:00.000Z'),
      firstPublishedAt: new Date('2024-01-01T00:00:00.000Z'),
    })
    .returning({ id: postTable.id })
  const postId = rows[0]!.id
  const revisions = await db
    .insert(contentTable)
    .values({ type: 'post', ownerId: postId, revisionNo: 1, status: 'published', body })
    .returning({ id: contentTable.id })
  await db.update(postTable).set({ publishedRevisionId: revisions[0]!.id }).where(eq(postTable.id, postId))
  return postId
}

async function seedComment(postId: number, content = 'first comment'): Promise<number> {
  const userRows = await db
    .insert(userTable)
    .values({ name: 'Commenter', email: `commenter-${randomUUID()}@example.com`, password: 'hashed' })
    .returning({ id: userTable.id })
  const rows = await db
    .insert(commentTable)
    .values({
      type: 'post',
      ownerId: postId,
      userId: userRows[0]!.id,
      content,
      body: 'first comment',
      rid: 0,
      rootId: 0,
      isPending: false,
    })
    .returning({ id: commentTable.id })
  return rows[0]!.id
}

async function seedPage(slug: string, draftBody?: LexicalEditorState): Promise<number> {
  const rows = await db
    .insert(pageTable)
    .values({
      slug,
      title: 'Etag page',
      published: true,
      publishedAt: new Date('2024-01-01T00:00:00.000Z'),
      firstPublishedAt: new Date('2024-01-01T00:00:00.000Z'),
    })
    .returning({ id: pageTable.id })
  const pageId = rows[0]!.id
  const revisions = await db
    .insert(contentTable)
    .values({ type: 'page', ownerId: pageId, revisionNo: 1, status: 'published', body })
    .returning({ id: contentTable.id })
  await db.update(pageTable).set({ publishedRevisionId: revisions[0]!.id }).where(eq(pageTable.id, pageId))
  if (draftBody !== undefined) {
    await db.insert(contentTable).values({
      type: 'page',
      ownerId: pageId,
      revisionNo: 2,
      status: 'draft',
      body: draftBody,
    })
  }
  return pageId
}

interface DetailRead {
  etag: string | null
  body: ContentPostBySlugOutput | ContentPageBySlugOutput
}

interface DetailCallOptions {
  ifNoneMatch?: string
  localization?: AppLocalization
  settings?: BlogSettingsBundle | null
}

function sidebarPostSlugs(result: DetailRead): string[] {
  return 'sidebarPosts' in result.body ? result.body.sidebarPosts.map((post) => post.permalink) : []
}

function sidebarTagSlugs(result: DetailRead): string[] {
  return 'tags' in result.body ? result.body.tags.map((tag) => tag.slug) : []
}

function notModifiedEtag(result: { body: unknown }): string | undefined {
  const parsed = contentNotModifiedSignalSchema.safeParse(result.body)
  return parsed.success ? parsed.data.etag : undefined
}

function expectServedPost(result: DetailRead): Exclude<ContentPostBySlugOutput, { kind: 'redirect' | 'not-modified' }> {
  if (!('sidebarPosts' in result.body)) {
    throw new Error('expected served post detail DTO')
  }
  return result.body
}

type ServedDetailBody =
  | Exclude<ContentPostBySlugOutput, { kind: 'redirect' | 'not-modified' }>
  | Exclude<ContentPageBySlugOutput, { kind: 'redirect' | 'not-modified' }>

function expectServedDetail(result: DetailRead): ServedDetailBody {
  if ('kind' in result.body) {
    throw new Error('expected served detail DTO, got signal')
  }
  return result.body
}

async function readPost(slug: string, options: DetailCallOptions = {}): Promise<DetailRead> {
  const res = await callRpc(
    '/public/content/posts/bySlug',
    { slug },
    makePublicCtx({
      db,
      localization: options.localization ?? LOCALIZATION,
      ...(options.settings === undefined ? {} : { settings: options.settings }),
    }),
    options.ifNoneMatch === undefined ? undefined : { 'If-None-Match': options.ifNoneMatch },
  )
  return { etag: res.headers.get('ETag'), body: await parseRpcJson(res, contentPostBySlugOutputSchema) }
}

async function readPage(slug: string, options: DetailCallOptions & { draft?: boolean } = {}): Promise<DetailRead> {
  const input = { slug, ...(options.draft === true ? { draft: true } : {}) }
  const res = await callRpc(
    '/public/content/pages/bySlug',
    input,
    options.draft === true
      ? makeAuthedCtx({ role: 'admin', db, localization: options.localization ?? LOCALIZATION })
      : makePublicCtx({
          db,
          localization: options.localization ?? LOCALIZATION,
          ...(options.settings === undefined ? {} : { settings: options.settings }),
        }),
    options.ifNoneMatch === undefined ? undefined : { 'If-None-Match': options.ifNoneMatch },
  )
  return { etag: res.headers.get('ETag'), body: await parseRpcJson(res, contentPageBySlugOutputSchema) }
}

describe('detail representation ETags', () => {
  it('post: the same representation still answers not-modified', async () => {
    await seedPost('etag-post')
    const first = await readPost('etag-post')
    expect(first.etag).toBeTruthy()

    expect(notModifiedEtag(await readPost('etag-post', { ifNoneMatch: first.etag! }))).toBe(first.etag)
  })

  it('post: a 6+ candidate sidebar pool still answers not-modified on a repeat request', async () => {
    await seedPost('etag-post')
    for (let i = 0; i < 6; i++) {
      await seedPost(`filler-${i}`)
    }

    const first = await readPost('etag-post')
    expect(expectServedPost(first).sidebarPosts).toHaveLength(5)

    const repeated = await readPost('etag-post', { ifNoneMatch: first.etag! })
    expect(notModifiedEtag(repeated)).toBe(first.etag)
  })

  it('post: the sidebar is stable within one site day and rotates on the next', async () => {
    await seedPost('etag-post')
    for (let i = 0; i < 6; i++) {
      await seedPost(`filler-${i}`)
    }

    const morning = await readPost('etag-post')
    vi.setSystemTime(new Date('2026-11-08T13:00:00.000Z'))
    const evening = await readPost('etag-post')
    expect(sidebarPostSlugs(evening)).toEqual(sidebarPostSlugs(morning))

    const rotations = new Set<string>()
    for (let day = 9; day <= 15; day++) {
      vi.setSystemTime(new Date(`2026-11-${String(day).padStart(2, '0')}T04:00:00.000Z`))
      rotations.add(sidebarPostSlugs(await readPost('etag-post')).join(','))
    }
    expect(rotations.size).toBeGreaterThan(1)
  })

  it('post: the sidebar rotation bucket follows the site time zone', async () => {
    await seedPost('etag-post')
    for (let i = 0; i < 6; i++) {
      await seedPost(`filler-${i}`)
    }

    vi.setSystemTime(new Date('2026-11-08T17:30:00.000Z'))
    const shanghai = await readPost('etag-post', {
      localization: { ...LOCALIZATION, timeZone: 'Asia/Shanghai' },
    })
    const utc = await readPost('etag-post', { localization: { ...LOCALIZATION, timeZone: 'UTC' } })

    expect(sidebarPostSlugs(utc)).not.toEqual(sidebarPostSlugs(shanghai))
  })

  it('post: random tags are stable within a day and rotate with the calendar day', async () => {
    setBlogSettingsBundleForTests(sidebarBundle({ recentPosts: 2, randomTags: 3 }))
    const postId = await seedPost('etag-post')

    for (let i = 0; i < 10; i++) {
      const tagRows = await db
        .insert(tagTable)
        .values({ name: `tag-${i}`, slug: `tag-${i}` })
        .returning({ id: tagTable.id })
      await db.insert(postTag).values({ postId, tagId: tagRows[0]!.id })
    }

    const first = await readPost('etag-post')
    const sameDay = await readPost('etag-post')
    expect(sidebarTagSlugs(sameDay)).toEqual(sidebarTagSlugs(first))
    expect(sidebarTagSlugs(first)).toHaveLength(3)

    const rotations = new Set<string>()
    for (let day = 9; day <= 15; day++) {
      vi.setSystemTime(new Date(`2026-11-${String(day).padStart(2, '0')}T04:00:00.000Z`))
      rotations.add(sidebarTagSlugs(await readPost('etag-post')).join(','))
    }
    expect(rotations.size).toBeGreaterThan(1)
  })

  it('post: sidebar widgets read the request-pinned settings, not the global snapshot', async () => {
    const postId = await seedPost('etag-post')
    const tagRows = await db.insert(tagTable).values({ name: 'pinned', slug: 'pinned' }).returning({ id: tagTable.id })
    await db.insert(postTag).values({ postId, tagId: tagRows[0]!.id })

    const pinned = sidebarBundle({ recentPosts: 0, randomTags: 0 })
    const res = await callRpc(
      '/public/content/posts/bySlug',
      { slug: 'etag-post' },
      makePublicCtx({ db, settings: pinned, localization: LOCALIZATION }),
    )
    const json = { etag: res.headers.get('ETag'), body: await parseRpcJson(res, contentPostBySlugOutputSchema) }

    const dto = expectServedDetail(json)
    expect('sidebarPosts' in dto ? dto.sidebarPosts : null).toEqual([])
    expect('tags' in dto ? dto.tags : null).toEqual([])
  })

  it.each<[string, Partial<AppLocalization>]>([
    ['locale', { locale: 'en-US' }],
    ['time zone', { timeZone: 'America/New_York' }],
    ['display format', { timeFormat: 'yyyy-LL-dd' }],
    ['settings revision', { revisions: { ...LOCALIZATION.revisions, detail: 'test-boot:0000000002' } }],
  ])('post: a %s change invalidates the old ETag', async (_name, override) => {
    await seedPost('etag-post')
    const base = await readPost('etag-post')

    const afterChange = await readPost('etag-post', {
      ifNoneMatch: base.etag!,
      localization: { ...LOCALIZATION, ...override },
    })
    expectServedDetail(afterChange)
    expect(afterChange.etag).not.toBe(base.etag)
  })

  it('post: a sidebar, likes or comment-key change invalidates the old ETag', async () => {
    const postId = await seedPost('etag-post')
    const base = await readPost('etag-post')

    await seedPost('sidebar-filler')
    resetRpcCacheStore()
    const withSidebar = await readPost('etag-post', { ifNoneMatch: base.etag! })
    expectServedDetail(withSidebar)
    expect(withSidebar.etag).not.toBe(base.etag)

    const metricWhere = and(eq(metricTable.type, 'post'), eq(metricTable.ownerId, postId))
    await db.update(metricTable).set({ voteUp: 4 }).where(metricWhere)
    resetRpcCacheStore()
    const withLikes = await readPost('etag-post', { ifNoneMatch: withSidebar.etag! })
    expectServedDetail(withLikes)
    expect(withLikes.etag).not.toBe(withSidebar.etag)

    await db.update(metricTable).set({ publicId: randomUUID() }).where(metricWhere)
    resetRpcCacheStore()
    const withNewKey = await readPost('etag-post', { ifNoneMatch: withLikes.etag! })
    expectServedDetail(withNewKey)
    expect(withNewKey.etag).not.toBe(withLikes.etag)
  })

  it('post: a new comment invalidates the old ETag even when the recent-comments widget is off', async () => {
    const bundle = sidebarBundle({ recentPosts: 5, randomTags: 10, recentComments: 0 })
    const localization: AppLocalization = {
      ...LOCALIZATION,
      revisions: representationRevisionsFor(bundle),
    }
    const postId = await seedPost('etag-post-comments')
    const base = await readPost('etag-post-comments', { settings: bundle, localization })

    await seedComment(postId)
    resetRpcCacheStore()
    const afterReply = await readPost('etag-post-comments', {
      ifNoneMatch: base.etag!,
      settings: bundle,
      localization,
    })

    expectServedDetail(afterReply)
    expect(afterReply.etag).not.toBe(base.etag)
  })

  it('post: a moderator comment edit invalidates the old ETag even when the sidebar is unchanged', async () => {
    const bundle = sidebarBundle({ recentPosts: 5, randomTags: 10, recentComments: 0 })
    const localization: AppLocalization = {
      ...LOCALIZATION,
      revisions: representationRevisionsFor(bundle),
    }
    const postId = await seedPost('etag-post-comment-edit')
    const commentId = await seedComment(postId, 'before moderation')
    const base = await readPost('etag-post-comment-edit', { settings: bundle, localization })

    await updateCommentBodyAndContent(db, commentId, 'after moderation', 'after moderation')
    resetRpcCacheStore()
    const afterEdit = await readPost('etag-post-comment-edit', {
      ifNoneMatch: base.etag!,
      settings: bundle,
      localization,
    })

    expectServedDetail(afterEdit)
    expect(afterEdit.etag).not.toBe(base.etag)
  })

  it('post: the shipped comment fingerprint never takes the 64-hex anonymous CSRF token shape', async () => {
    const postId = await seedPost('etag-post-fingerprint-shape')
    await seedComment(postId)
    const result = await readPost('etag-post-fingerprint-shape')

    const critical = expectServedDetail(result).critical
    expect(critical?.commentsFingerprint).toBeTruthy()
    expect(critical?.commentsFingerprint).not.toMatch(/[0-9a-f]{64}/)
  })

  it('post: a real settings save (new snapshot revision) invalidates the old ETag', async () => {
    await seedPost('etag-post')
    const first = await readPost('etag-post')
    const baseEtag = first.etag
    expect(baseEtag).toBeTruthy()

    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      siteIdentity: { ...TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!, title: 'Renamed site' },
    })
    const res = await callRpc('/public/content/posts/bySlug', {}, makePublicCtx({ db }), { 'If-None-Match': baseEtag! })
    expect(res.headers.get('ETag')).not.toBe(baseEtag)
  })

  it('post: a draft preview never carries or honours the published ETag', async () => {
    const rows = await db
      .insert(postTable)
      .values({ slug: 'secret', title: 'Secret', published: false, visible: false, authorId: 1 })
      .returning({ id: postTable.id })
    await db.insert(contentTable).values({
      type: 'post',
      ownerId: rows[0]!.id,
      revisionNo: 1,
      status: 'draft',
      body,
    })

    const readDraft = async (ifNoneMatch?: string) => {
      const res = await callRpc(
        '/public/content/posts/bySlug',
        { slug: 'secret' },
        makeAuthedCtx({ role: 'author', userId: '1', db, localization: LOCALIZATION }),
        ifNoneMatch === undefined ? undefined : { 'If-None-Match': ifNoneMatch },
      )
      return {
        etag: res.headers.get('ETag'),
        body: await parseRpcJson(res, draftMarkerBodySchema),
      }
    }

    const first = await readDraft()
    expect(first.etag).toBeNull()
    expect(first.body.draftMarker).toBe('draft')

    const repeated = await readDraft('W/"stale"')
    expect(repeated.etag).toBeNull()
    expect(repeated.body.draftMarker).toBe('draft')
  })

  it('page: the same representation still answers not-modified', async () => {
    await seedPage('etag-page')
    const first = await readPage('etag-page')
    expect(first.etag).toBeTruthy()

    const repeated = await readPage('etag-page', { ifNoneMatch: first.etag! })
    expect(notModifiedEtag(repeated)).toBe(first.etag)
  })

  it.each<[string, Partial<AppLocalization>]>([
    ['locale', { locale: 'zh-TW' }],
    ['settings revision', { revisions: { ...LOCALIZATION.revisions, detail: 'test-boot:0000000003' } }],
  ])('page: a %s change invalidates the old ETag', async (_name, override) => {
    await seedPage('etag-page')
    const base = await readPage('etag-page')

    const afterChange = await readPage('etag-page', {
      ifNoneMatch: base.etag!,
      localization: { ...LOCALIZATION, ...override },
    })
    expectServedDetail(afterChange)
    expect(afterChange.etag).not.toBe(base.etag)
  })

  it('page: a drafts revision change invalidates the published ETag', async () => {
    const pageId = await seedPage('etag-page')
    const base = await readPage('etag-page')

    const revisions = await db
      .insert(contentTable)
      .values({ type: 'page', ownerId: pageId, revisionNo: 2, status: 'published', body: [] })
      .returning({ id: contentTable.id })
    await db.update(pageTable).set({ publishedRevisionId: revisions[0]!.id }).where(eq(pageTable.id, pageId))
    resetRpcCacheStore()

    const republished = await readPage('etag-page', { ifNoneMatch: base.etag! })
    expectServedDetail(republished)
    expect(republished.etag).not.toBe(base.etag)
  })

  it('page: a `?draft=true` preview always renders, even with a matching published tag', async () => {
    await seedPage('about', lexicalBodyWith([lexicalParagraph('Draft body.')]))
    const published = await readPage('about')

    const draft = await readPage('about', { draft: true, ifNoneMatch: published.etag! })
    expectServedDetail(draft)
    expect(draft.etag).toBeNull()
  })
})

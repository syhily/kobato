import { page as pageMetaTable } from '@kobato/db/sqlite/schema/page'
import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { revisionLifecycleForPolicy, saveBody } from '@kobato/server/domains/publishing/lifecycle'
import { deleteEntityMeta, saveEntityMeta } from '@kobato/server/domains/publishing/mutations'
import { entityMetaPolicy } from '@kobato/server/domains/publishing/policy'
import { upsertAdminCategory } from '@kobato/server/domains/taxonomies/categories/mutate'
import { countEntryFiles } from '@kobato/server/infra/cache/file-store'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { lexicalBodyWith, lexicalParagraph, stubMusicResolver } from '@kobato/server/tests/utils/lexical'
import { adminActor } from '@kobato/server/tests/utils/session'
import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import '@kobato/server/domains/publishing/render-warmup'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import '@kobato/server/render/warmup/content-cache'

const warmMock = vi.spyOn(await import('@kobato/server/domains/publishing/render-warmup'), 'warmContentRenderCaches')
const invalidateMock = vi.spyOn(await import('@kobato/server/domains/publishing/service'), 'invalidateContent')

const ADMIN_ACTOR = adminActor()

const db = getTestDb()

const VALID_BODY = lexicalBodyWith([lexicalParagraph('hi')])
const NO_MUSIC = stubMusicResolver()

const coverPng = await sharp({ create: { width: 200, height: 200, channels: 3, background: { r: 32, g: 64, b: 128 } } })
  .png()
  .toBuffer()
const coverDataUri = `data:image/png;base64,${coverPng.toString('base64')}`

beforeEach(async () => {
  warmMock.mockClear()
  invalidateMock.mockClear()
  await clearAllTables(db)
})

async function postIdBySlug(slug: string): Promise<number> {
  const rows = await db.select({ id: postMetaTable.id }).from(postMetaTable).where(eq(postMetaTable.slug, slug))
  return rows[0].id
}

async function pageIdBySlug(slug: string): Promise<number> {
  const rows = await db.select({ id: pageMetaTable.id }).from(pageMetaTable).where(eq(pageMetaTable.slug, slug))
  return rows[0].id
}

async function bucketHasEntries(bucket: string): Promise<boolean> {
  return (await countEntryFiles(bucket)) > 0
}

describe('render cache warmup on content publish/update', () => {
  it('warms the OG + calendar buckets after a post publish', async () => {
    await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { title: 'Hello World', cover: coverDataUri },
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    const postId = await postIdBySlug('hello-world')

    const result = await saveBody(
      db,
      revisionLifecycleForPolicy(entityMetaPolicy('post')),
      {
        settings: getBlogSettingsBundleSync(),
        entityId: postId,
        body: VALID_BODY,
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'publish',
      ADMIN_ACTOR,
    )
    expect(result.status).toBe('saved')

    expect(warmMock.mock.calls.at(-1)?.[0]).toMatchObject({
      slug: 'hello-world',
      title: 'Hello World',
      summary: '',
      cover: coverDataUri,
    })
    await vi.waitFor(
      async () => {
        expect(await bucketHasEntries('og')).toBe(true)
        expect(await bucketHasEntries('calendar')).toBe(true)
      },
      { timeout: 8_000 },
    )
  })

  it('a live meta update clears the buckets and requests the warm-up; a non-live one only clears', async () => {
    await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { title: 'Live Post', cover: coverDataUri },
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    const liveId = await postIdBySlug('live-post')
    await saveBody(
      db,
      revisionLifecycleForPolicy(entityMetaPolicy('post')),
      {
        settings: getBlogSettingsBundleSync(),
        entityId: liveId,
        body: VALID_BODY,
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'publish',
      ADMIN_ACTOR,
    )
    warmMock.mockClear()
    invalidateMock.mockClear()

    await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { id: liveId, title: 'Live Post Renamed' },
      id: { id: liveId, title: 'Live Post Renamed' }.id,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    expect(invalidateMock).toHaveBeenCalledWith(
      { entity: 'post' },
      expect.objectContaining({ slug: 'live-post-renamed', title: 'Live Post Renamed' }),
    )
    expect(warmMock).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'live-post-renamed', title: 'Live Post Renamed' }),
    )

    await deleteEntityMeta({
      kind: 'post',
      id: liveId,
      db: db,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    warmMock.mockClear()
    invalidateMock.mockClear()
    await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { id: liveId, title: 'Live Post Renamed Again' },
      id: { id: liveId, title: 'Live Post Renamed Again' }.id,
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    expect(invalidateMock).toHaveBeenCalledWith({ entity: 'post' }, null)
    expect(warmMock).not.toHaveBeenCalled()
  })

  it('warms after a page publish with the site-description summary fallback', async () => {
    await saveEntityMeta({
      kind: 'page',
      db: db,
      input: { title: 'About', cover: coverDataUri },
      actor: { id: 1, role: 'admin' },
      settings: getBlogSettingsBundleSync(),
    })
    const pageId = await pageIdBySlug('about')

    const result = await saveBody(
      db,
      revisionLifecycleForPolicy(entityMetaPolicy('page')),
      {
        settings: getBlogSettingsBundleSync(),
        entityId: pageId,
        body: VALID_BODY,
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'publish',
      ADMIN_ACTOR,
    )
    expect(result.status).toBe('saved')

    expect(warmMock.mock.calls.at(-1)?.[0]).toMatchObject({
      slug: 'about',
      title: 'About',
      summary: '诗与梦想的远方',
      cover: coverDataUri,
    })
  })

  it('a failed warm never reaches the publish path', async () => {
    await saveEntityMeta({
      kind: 'post',
      db: db,
      input: { title: 'Fragile Render', cover: 'ftp://example.com/broken.png' },
      actor: ADMIN_ACTOR,
      settings: getBlogSettingsBundleSync(),
    })
    const postId = await postIdBySlug('fragile-render')

    const result = await saveBody(
      db,
      revisionLifecycleForPolicy(entityMetaPolicy('post')),
      {
        settings: getBlogSettingsBundleSync(),
        entityId: postId,
        body: VALID_BODY,
        authorId: null,
        resolveMusicEmbeds: NO_MUSIC,
      },
      'publish',
      ADMIN_ACTOR,
    )
    expect(result.status).toBe('saved')
    expect(warmMock).toHaveBeenCalled()
  })
})

describe('category OG warmup', () => {
  it('warms the category OG card after a category create', async () => {
    await upsertAdminCategory(
      db,
      { name: 'Tech Notes', cover: coverDataUri, description: '' },
      getBlogSettingsBundleSync(),
    )

    expect(warmMock.mock.calls.at(-1)?.[0]).toMatchObject({
      slug: 'cat-tech-notes',
      title: 'Tech Notes',
      summary: '诗与梦想的远方',
      cover: coverDataUri,
    })
    await vi.waitFor(
      async () => {
        expect(await bucketHasEntries('og')).toBe(true)
      },
      { timeout: 8_000 },
    )
  })

  it('re-warms under the new content-hash key after a category rename', async () => {
    const created = await upsertAdminCategory(
      db,
      { name: 'Old Cat', cover: coverDataUri, description: 'old summary' },
      getBlogSettingsBundleSync(),
    )
    warmMock.mockClear()

    await upsertAdminCategory(
      db,
      {
        id: Number(created.id),
        name: 'New Cat',
        cover: coverDataUri,
        description: 'new summary',
      },
      getBlogSettingsBundleSync(),
    )

    expect(warmMock.mock.calls.at(-1)?.[0]).toMatchObject({
      slug: 'cat-new-cat',
      title: 'New Cat',
      summary: 'new summary',
      cover: coverDataUri,
    })
  })
})

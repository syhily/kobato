import { sqliteOf } from '@kobato/db/sqlite/database'
import { page as pageMetaTable } from '@kobato/db/sqlite/schema/page'
import { post as postMetaTable } from '@kobato/db/sqlite/schema/post'
import { eq } from 'drizzle-orm'

import '../../../../../src/domains/content/render-warmup'
import sharp from 'sharp'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { saveBody } from '../../../../../src/domains/content/lifecycle'
import { createPageMeta, pageRevisionLifecycle } from '../../../../../src/domains/pages/mutations'
import {
  createPostMeta,
  deletePostMeta,
  postRevisionLifecycle,
  updatePostMeta,
} from '../../../../../src/domains/posts/mutations'
import { upsertAdminCategory } from '../../../../../src/domains/taxonomies/categories/services/mutate'
import { countEntryFiles } from '../../../../../src/infra/cache/file-store'
import { clearAllTables, getTestDb } from '../../../../utils/integration-db'
import { lexicalBodyWith, lexicalParagraph, stubMusicResolver } from '../../../../utils/lexical'

const warmMock = vi.spyOn(await import('../../../../../src/domains/content/render-warmup'), 'warmContentRenderCaches')
const invalidateMock = vi.spyOn(await import('../../../../../src/domains/content/invalidate'), 'invalidateContent')

import '../../../../../src/render/warmup/content-cache'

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
  const rows = await sqliteOf(db)
    .select({ id: postMetaTable.id })
    .from(postMetaTable)
    .where(eq(postMetaTable.slug, slug))
  return rows[0]!.id
}

async function pageIdBySlug(slug: string): Promise<number> {
  const rows = await sqliteOf(db)
    .select({ id: pageMetaTable.id })
    .from(pageMetaTable)
    .where(eq(pageMetaTable.slug, slug))
  return rows[0]!.id
}

async function bucketHasEntries(bucket: string): Promise<boolean> {
  return (await countEntryFiles(bucket)) > 0
}

describe('render cache warmup on content publish/update', () => {
  it('warms the OG + calendar buckets after a post publish', async () => {
    await createPostMeta(db, { title: 'Hello World', cover: coverDataUri }, null)
    const postId = await postIdBySlug('hello-world')

    const result = await saveBody(
      db,
      postRevisionLifecycle,
      { entityId: postId, body: VALID_BODY, authorId: null, resolveMusicEmbeds: NO_MUSIC },
      'publish',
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
    await createPostMeta(db, { title: 'Live Post', cover: coverDataUri }, null)
    const liveId = await postIdBySlug('live-post')
    await saveBody(
      db,
      postRevisionLifecycle,
      { entityId: liveId, body: VALID_BODY, authorId: null, resolveMusicEmbeds: NO_MUSIC },
      'publish',
    )
    warmMock.mockClear()
    invalidateMock.mockClear()

    await updatePostMeta(db, { id: liveId, title: 'Live Post Renamed' })
    expect(invalidateMock).toHaveBeenCalledWith(
      { entity: 'post' },
      expect.objectContaining({ slug: 'live-post-renamed', title: 'Live Post Renamed' }),
    )
    expect(warmMock).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'live-post-renamed', title: 'Live Post Renamed' }),
    )

    await deletePostMeta(db, liveId)
    warmMock.mockClear()
    invalidateMock.mockClear()
    await updatePostMeta(db, { id: liveId, title: 'Live Post Renamed Again' })
    expect(invalidateMock).toHaveBeenCalledWith({ entity: 'post' }, null)
    expect(warmMock).not.toHaveBeenCalled()
  })

  it('warms after a page publish with the site-description summary fallback', async () => {
    await createPageMeta(db, { title: 'About', cover: coverDataUri }, null)
    const pageId = await pageIdBySlug('about')

    const result = await saveBody(
      db,
      pageRevisionLifecycle,
      { entityId: pageId, body: VALID_BODY, authorId: null, resolveMusicEmbeds: NO_MUSIC },
      'publish',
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
    await createPostMeta(db, { title: 'Fragile Render', cover: 'ftp://example.com/broken.png' }, null)
    const postId = await postIdBySlug('fragile-render')

    const result = await saveBody(
      db,
      postRevisionLifecycle,
      { entityId: postId, body: VALID_BODY, authorId: null, resolveMusicEmbeds: NO_MUSIC },
      'publish',
    )
    expect(result.status).toBe('saved')
    expect(warmMock).toHaveBeenCalled()
  })
})

describe('category OG warmup', () => {
  it('warms the category OG card after a category create', async () => {
    await upsertAdminCategory(db, { name: 'Tech Notes', cover: coverDataUri, description: '' })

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
    const created = await upsertAdminCategory(db, { name: 'Old Cat', cover: coverDataUri, description: 'old summary' })
    warmMock.mockClear()

    await upsertAdminCategory(db, {
      id: Number(created.id),
      name: 'New Cat',
      cover: coverDataUri,
      description: 'new summary',
    })

    expect(warmMock.mock.calls.at(-1)?.[0]).toMatchObject({
      slug: 'cat-new-cat',
      title: 'New Cat',
      summary: 'new summary',
      cover: coverDataUri,
    })
  })
})

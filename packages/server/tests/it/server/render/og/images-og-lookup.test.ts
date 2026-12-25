import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { page as pageTable } from '@kobato/db/sqlite/schema/page'
import { post as postTable } from '@kobato/db/sqlite/schema/post'
import '@kobato/server/render/og/render'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { requestResource } from '@kobato/server/tests/utils/resource-http'
import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

import { getTestRuntime } from '@kobato/server/tests/utils/test-runtime'

const drawnTitles: string[] = []
const baseRuntime = getTestRuntime()
const ogRuntime = {
  ...baseRuntime,
  integrations: {
    ...baseRuntime.integrations,
    publicResources: {
      drawOpenGraph: async ({ title }: { title: string }) => {
        drawnTitles.push(title)
        const hue = Array.from(title).reduce((acc, ch) => (acc + ch.charCodeAt(0) * 37) % 360, 0)
        const r = (hue * 3) % 255
        const g = (hue * 7) % 255
        const b = (hue * 11) % 255
        return sharp({ create: { width: 32, height: 32, channels: 3, background: { r, g, b } } })
          .png()
          .toBuffer()
      },
    },
  },
}

const coverPng = await sharp({ create: { width: 200, height: 200, channels: 3, background: { r: 32, g: 64, b: 128 } } })
  .png()
  .toBuffer()
const coverDataUri = `data:image/png;base64,${coverPng.toString('base64')}`

beforeEach(async () => {
  drawnTitles.length = 0
  const { wipeCache } = await import('@kobato/server/infra/cache/file-store')
  const { wipeMemoryCache } = await import('@kobato/server/infra/cache/memory-store')
  await wipeCache()
  wipeMemoryCache()
  setBlogSettingsBundleForTests(TEST_BLOG_SETTINGS_BUNDLE)
  await clearAllTables(db)
})

async function seedPost(opts: {
  slug: string
  title?: string
  summary?: string
  published?: boolean
  publishedAt?: Date
  withRevision?: boolean
}): Promise<number> {
  const rows = await db
    .insert(postTable)
    .values({
      slug: opts.slug,
      title: opts.title ?? opts.slug,
      summary: opts.summary ?? '',
      cover: coverDataUri,
      published: opts.published ?? true,
      publishedAt: opts.publishedAt ?? new Date('2020-01-01'),
      firstPublishedAt: new Date('2020-01-01'),
      visible: true,
    })
    .returning({ id: postTable.id })
  const postId = rows[0].id
  if (opts.withRevision ?? true) {
    const revisions = await db
      .insert(contentTable)
      .values({ type: 'post', ownerId: postId, revisionNo: 1, status: 'published', body: [] })
      .returning({ id: contentTable.id })
    await db.update(postTable).set({ publishedRevisionId: revisions[0].id }).where(eq(postTable.id, postId))
  }
  return postId
}

async function seedPage(opts: { slug: string; title?: string; publishedAt?: Date }): Promise<number> {
  const rows = await db
    .insert(pageTable)
    .values({
      slug: opts.slug,
      title: opts.title ?? opts.slug,
      cover: coverDataUri,
      published: true,
      publishedAt: opts.publishedAt ?? new Date('2020-01-01'),
      firstPublishedAt: new Date('2020-01-01'),
    })
    .returning({ id: pageTable.id })
  const pageId = rows[0].id
  const revisions = await db
    .insert(contentTable)
    .values({ type: 'page', ownerId: pageId, revisionNo: 1, status: 'published', body: [] })
    .returning({ id: contentTable.id })
  await db.update(pageTable).set({ publishedRevisionId: revisions[0].id }).where(eq(pageTable.id, pageId))
  return pageId
}

async function requestOg(slug: string) {
  return requestResource(`/images/og/${encodeURIComponent(slug)}.png`, { db, runtime: ogRuntime })
}

async function ogBytes(response: Response): Promise<Uint8Array | null> {
  if (response.status !== 200) {
    return null
  }
  return new Uint8Array(await response.arrayBuffer())
}

describe('OG image slug resolution', () => {
  it('answers an ok PNG when slug matches a public post', async () => {
    await seedPost({ slug: 'hello', title: 'Hello', summary: 'World' })

    const bytes = await ogBytes(await requestOg('hello'))
    expect(bytes).not.toBeNull()
    expect(Array.from(bytes!.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47])
    expect(drawnTitles).toEqual(['Hello'])
  })

  it('answers an ok PNG when slug matches a public page', async () => {
    await seedPage({ slug: 'about', title: 'About' })

    const bytes = await ogBytes(await requestOg('about'))
    expect(bytes).not.toBeNull()
    expect(Array.from(bytes!.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47])
    expect(drawnTitles).toEqual(['About'])
  })

  it('falls back when slug matches neither post nor page', async () => {
    const answer = await requestOg('nonexistent')
    expect(answer.status).toBe(302)
    expect(drawnTitles).toEqual([])
  })

  it('falls back when post is not public', async () => {
    await seedPost({ slug: 'draft-post', published: false, withRevision: false })

    const awaited2 = await requestOg('draft-post')
    expect(awaited2.status).toBe(302)
  })

  it('falls back when page is scheduled (publishedAt in the future)', async () => {
    await seedPage({ slug: 'scheduled-page', publishedAt: new Date('2099-01-01') })

    const awaited3 = await requestOg('scheduled-page')
    expect(awaited3.status).toBe(302)
  })

  it('uses post data when both post and page match (post wins)', async () => {
    await seedPost({ slug: 'collision', title: 'Hello', summary: 'World' })
    await seedPage({ slug: 'collision', title: 'About' })

    const bytes = await ogBytes(await requestOg('collision'))
    expect(bytes).not.toBeNull()
    expect(drawnTitles).toHaveLength(1)
    expect(drawnTitles).toEqual(['Hello'])
  })

  it('falls back for an empty slug', async () => {
    const awaited4 = await requestOg('')
    expect(awaited4.status).toBe(302)
  })
})

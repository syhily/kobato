import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { content as contentTable } from '@kobato/db/sqlite/schema/content'
import { post as postTable } from '@kobato/db/sqlite/schema/post'
import { postTag } from '@kobato/db/sqlite/schema/post-tag'
import { category as categoryTable, tag as tagTable } from '@kobato/db/sqlite/schema/taxonomy'
import { toWireError } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { generateFeeds } from '@kobato/server/render/feed/generator'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()
const sdb = db

beforeEach(async () => {
  await clearAllTables(db)
})

async function seedCategory(name: string, slug: string): Promise<number> {
  const rows = await sdb.insert(categoryTable).values({ name, slug, cover: '' }).returning({ id: categoryTable.id })
  return rows[0].id
}

async function seedTag(name: string, slug: string): Promise<number> {
  const rows = await sdb.insert(tagTable).values({ name, slug }).returning({ id: tagTable.id })
  return rows[0].id
}

async function seedPost(opts: { slug: string; title: string; categoryId?: number }): Promise<number> {
  const rows = await sdb
    .insert(postTable)
    .values({
      slug: opts.slug,
      title: opts.title,
      summary: '',
      published: true,
      publishedAt: new Date('2024-01-01'),
      firstPublishedAt: new Date('2024-01-01'),
      categoryId: opts.categoryId ?? null,
    })
    .returning({ id: postTable.id })
  const postId = rows[0].id
  const revisions = await sdb
    .insert(contentTable)
    .values({ type: 'post', ownerId: postId, revisionNo: 1, status: 'published', body: [] })
    .returning({ id: contentTable.id })
  await sdb.update(postTable).set({ publishedRevisionId: revisions[0].id }).where(eq(postTable.id, postId))
  return postId
}

async function linkTag(postId: number, tagId: number): Promise<void> {
  await sdb.insert(postTag).values({ postId, tagId })
}

function itemCount(rss: string): number {
  return (rss.match(/<item>/g) ?? []).length
}

describe('services/feed — generateFeeds (channel envelope)', () => {
  it('produces both rss + atom strings even when there are zero posts', async () => {
    const feeds = await generateFeeds(db, { settings: getBlogSettingsBundleSync(), locale: 'zh-CN' })

    expect(feeds.rss).toContain('<?xml version=')
    expect(feeds.atom).toContain('<?xml version=')
    expect(feeds.rss).toContain('<rss')
    expect(feeds.atom).toContain('<feed xml:lang="zh-CN" xmlns="http://www.w3.org/2005/Atom">')
  })

  it('declares zh-CN language on both feeds', async () => {
    const feeds = await generateFeeds(db, { settings: getBlogSettingsBundleSync(), locale: 'zh-CN' })
    expect(feeds.rss).toContain('<language>zh-CN</language>')
    expect(feeds.atom).toContain('xml:lang="zh-CN"')
  })

  it.each(['en-US', 'zh-CN', 'zh-TW', 'zh-HK'] as const)(
    'uses the EXPLICIT %s locale, not the settings snapshot',
    async (locale) => {
      const feeds = await generateFeeds(db, { settings: getBlogSettingsBundleSync(), locale })
      expect(feeds.rss).toContain(`<language>${locale}</language>`)
      expect(feeds.atom).toContain(`xml:lang="${locale}"`)
      if (locale !== 'zh-CN') {
        expect(feeds.rss).not.toContain('<language>zh-CN</language>')
      }
    },
  )

  it('does not set a custom generator string (uses the feed library default)', async () => {
    const feeds = await generateFeeds(db, { settings: getBlogSettingsBundleSync(), locale: 'zh-CN' })
    expect(feeds.rss).not.toContain('<generator>WordPress 3.2.1</generator>')
  })

  it('limits the selection to the configured feed page size', async () => {
    setBlogSettingsBundleForTests({
      ...TEST_BLOG_SETTINGS_BUNDLE,
      content: { ...TEST_BLOG_SETTINGS_BUNDLE.content!, feed: { full: true, size: 1 } },
    })
    await seedPost({ slug: 'first', title: 'First' })
    await seedPost({ slug: 'second', title: 'Second' })

    const feeds = await generateFeeds(db, { settings: getBlogSettingsBundleSync(), locale: 'zh-CN' })
    expect(itemCount(feeds.rss)).toBe(1)
  })

  it('filters the selection by the category/tag scopes', async () => {
    const techId = await seedCategory('技术', 'tech')
    const tagId = await seedTag('react', 'react')
    await seedPost({ slug: 'in-tech', title: 'In Tech', categoryId: techId })
    const tagged = await seedPost({ slug: 'tagged-react', title: 'Tagged React' })
    await linkTag(tagged, tagId)

    const byCategory = await generateFeeds(db, {
      settings: getBlogSettingsBundleSync(),
      locale: 'zh-CN',
      category: 'tech',
    })
    expect(itemCount(byCategory.rss)).toBe(1)
    expect(byCategory.rss).toContain('In Tech')

    const byTag = await generateFeeds(db, { settings: getBlogSettingsBundleSync(), locale: 'zh-CN', tag: 'react' })
    expect(itemCount(byTag.rss)).toBe(1)
    expect(byTag.rss).toContain('Tagged React')
    expect(byTag.rss).not.toContain('In Tech')
  })

  it('resolves scopes by slug-or-name through the wired taxonomy resolvers', async () => {
    const techId = await seedCategory('技术', 'tech')
    const tagId = await seedTag('React', 'react')
    await seedPost({ slug: 'in-tech', title: 'In Tech', categoryId: techId })
    const tagged = await seedPost({ slug: 'tagged-react', title: 'Tagged React' })
    await linkTag(tagged, tagId)

    const byCategoryName = await generateFeeds(db, {
      settings: getBlogSettingsBundleSync(),
      locale: 'zh-CN',
      category: '技术',
    })
    expect(itemCount(byCategoryName.rss)).toBe(1)
    expect(byCategoryName.rss).toContain('In Tech')

    const byTagName = await generateFeeds(db, { settings: getBlogSettingsBundleSync(), locale: 'zh-CN', tag: 'React' })
    expect(itemCount(byTagName.rss)).toBe(1)
    expect(byTagName.rss).toContain('Tagged React')
  })

  it('does not emit `xml-stylesheet` (client XSLT is deprecated in browsers)', async () => {
    const feeds = await generateFeeds(db, { settings: getBlogSettingsBundleSync(), locale: 'zh-CN' })
    expect(feeds.rss).not.toMatch(/xml-stylesheet/i)
    expect(feeds.atom).not.toMatch(/xml-stylesheet/i)
  })

  it('emits one <category> per known catalog category', async () => {
    await seedCategory('技术', 'tech')
    await seedCategory('杂谈', 'misc')

    const feeds = await generateFeeds(db, { settings: getBlogSettingsBundleSync(), locale: 'zh-CN' })
    expect(feeds.rss).toContain('<category>技术</category>')
    expect(feeds.rss).toContain('<category>杂谈</category>')
  })

  it('uses /cats/<slug>/feed and /cats/<slug>/feed/atom URLs when scoped to a category', async () => {
    const feeds = await generateFeeds(db, { settings: getBlogSettingsBundleSync(), locale: 'zh-CN', category: 'tech' })
    expect(feeds.atom).toContain('/cats/tech/feed')
  })

  it('uses /tags/<slug>/feed and /tags/<slug>/feed/atom URLs when scoped to a tag', async () => {
    const feeds = await generateFeeds(db, { settings: getBlogSettingsBundleSync(), locale: 'zh-CN', tag: 'react' })
    expect(feeds.atom).toContain('/tags/react/feed')
  })

  it('rejects calls that pass both category and tag through the typed scope-conflict descriptor', async () => {
    const conflict = generateFeeds(db, {
      settings: getBlogSettingsBundleSync(),
      locale: 'zh-CN',
      category: 'tech',
      tag: 'react',
    })

    await expect(conflict).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      descriptor: { messageKey: 'feeds.error.scopeConflict' },
    })
    const wire = toWireError(await conflict.catch((error: unknown) => error), createServerTranslator('zh-CN'))
    expect(wire.message).toBe('Feed 不能同时指定分类和标签。')
  })
})

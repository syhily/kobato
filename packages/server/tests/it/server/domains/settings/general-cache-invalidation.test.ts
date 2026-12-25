import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import { sectionChangeHandler } from '@kobato/server/domains/settings/section-changes'
import {
  refreshBlogSettings,
  buildInstallSectionRows,
  seedInstallSections,
  updateBlogSettingsSection,
} from '@kobato/server/domains/settings/service'
import { APP_VERSION } from '@kobato/server/infra/app-identity'
import { countEntryFiles, resolveCacheRoot } from '@kobato/server/infra/cache/file-store'
import { get, set, through } from '@kobato/server/infra/cache/registry'
import { englishTextFor } from '@kobato/server/infra/http/errors'
import { captureAppSnapshot, getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { Buffer } from 'node:buffer'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const zodSchema1 = z.object({ rss: z.string().trim(), atom: z.string().trim() })
const zodSchema2 = z.instanceof(Buffer)
const zodSchema3 = verbatimStringSchema
const zodSchema4 = z.array(z.string().trim())

const db = getTestDb()

function revisions() {
  return captureAppSnapshot().localization.revisions
}

function feedParams(settingsRevision = revisions().feed) {
  return { scope: 'all', locale: 'zh-CN' as const, version: APP_VERSION, settingsRevision }
}

function calendarParams(settingsRevision = revisions().calendar) {
  return {
    date: '2026-06-17',
    theme: 'light' as const,
    locale: 'zh-CN' as const,
    version: APP_VERSION,
    settingsRevision,
  }
}

const ALL_SCOPES = ['detail', 'listing', 'feed', 'calendar', 'og', 'manifest', 'sitemap'] as const
const PAGE_SCOPES = ['detail', 'listing'] as const

const INSTALL_INPUT = { title: 'Test Blog', name: 'Admin', email: 'admin@example.com', hostname: 'localhost' }

function seedInstalledSite(): void {
  const built = buildInstallSectionRows(INSTALL_INPUT)
  if (!built.ok) {
    throw new Error(englishTextFor(built.descriptor))
  }
  db.transaction(() => {
    seedInstallSections(db, built.rows, null)
  })
}

beforeEach(async () => {
  await clearAllTables(db)
  seedInstalledSite()
  await refreshBlogSettings(db)
})

describe('settings sections — section-scoped representation generations', () => {
  it('installs the reclaim handlers for every section whose values feed the renders', () => {
    for (const section of ['general', 'content', 'assets', 'sidebar', 'fonts'] as const) {
      expect(typeof sectionChangeHandler(section)).toBe('function')
    }
  })

  it('admin-only sections (security/backup/limits/mail) move NO scope', async () => {
    const before = revisions()

    await updateBlogSettingsSection(db, 'security', { csrf: { enabled: false } }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    expect(revisions()).toEqual(before)

    await updateBlogSettingsSection(db, 'backup', { retention: { days: 31 } }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    expect(revisions()).toEqual(before)

    await updateBlogSettingsSection(db, 'limits', { maxRequestBodySize: 5 * 1024 * 1024 }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    expect(revisions()).toEqual(before)

    await updateBlogSettingsSection(db, 'mail', { mail: { enabled: false } }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    expect(revisions()).toEqual(before)

    expect(Object.keys(revisions()).sort()).toEqual([...ALL_SCOPES].sort())
  })

  it('general moves every public representation and the page shell', async () => {
    const before = revisions()
    await updateBlogSettingsSection(db, 'general', { locale: 'zh-TW' }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    const after = revisions()

    for (const scope of [...PAGE_SCOPES, 'feed', 'calendar', 'og', 'manifest', 'sitemap'] as const) {
      expect(after[scope]).not.toBe(before[scope])
    }
  })

  it('content moves feed + page shell only', async () => {
    const before = revisions()
    await updateBlogSettingsSection(db, 'content', { feed: { size: 5 } }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    const after = revisions()

    expect(after.feed).not.toBe(before.feed)
    for (const scope of PAGE_SCOPES) {
      expect(after[scope]).not.toBe(before[scope])
    }
    for (const scope of ['calendar', 'og', 'manifest', 'sitemap'] as const) {
      expect(after[scope]).toBe(before[scope])
    }
  })

  it('assets moves feed + manifest + page shell', async () => {
    const before = revisions()
    await updateBlogSettingsSection(db, 'assets', { asset: { host: 'cdn.example.com' } }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    const after = revisions()

    for (const scope of [...PAGE_SCOPES, 'feed', 'manifest'] as const) {
      expect(after[scope]).not.toBe(before[scope])
    }
    for (const scope of ['calendar', 'og', 'sitemap'] as const) {
      expect(after[scope]).toBe(before[scope])
    }
  })

  it('sidebar moves calendar + page shell, not feed/og/manifest', async () => {
    const before = revisions()
    await updateBlogSettingsSection(db, 'sidebar', { sidebar: { dailyQuote: { source: 'local' } } }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    const after = revisions()

    expect(after.calendar).not.toBe(before.calendar)
    for (const scope of PAGE_SCOPES) {
      expect(after[scope]).not.toBe(before[scope])
    }
    for (const scope of ['feed', 'og', 'manifest', 'sitemap'] as const) {
      expect(after[scope]).toBe(before[scope])
    }
  })

  it('seo moves og + page shell only', async () => {
    const before = revisions()
    await updateBlogSettingsSection(db, 'seo', { og: { width: 1200, height: 800 } }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    const after = revisions()

    expect(after.og).not.toBe(before.og)
    for (const scope of PAGE_SCOPES) {
      expect(after[scope]).not.toBe(before[scope])
    }
    for (const scope of ['feed', 'calendar', 'manifest', 'sitemap'] as const) {
      expect(after[scope]).toBe(before[scope])
    }
  })

  it('fonts moves calendar + og + page shell', async () => {
    const before = revisions()
    await updateBlogSettingsSection(db, 'fonts', { og: { family: 'OPPO Sans' } }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    const after = revisions()

    for (const scope of [...PAGE_SCOPES, 'calendar', 'og'] as const) {
      expect(after[scope]).not.toBe(before[scope])
    }
    for (const scope of ['feed', 'manifest', 'sitemap'] as const) {
      expect(after[scope]).toBe(before[scope])
    }
  })

  it('comments moves the page shell only', async () => {
    const before = revisions()
    await updateBlogSettingsSection(db, 'comments', { comments: { size: 20 } }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    const after = revisions()

    for (const scope of PAGE_SCOPES) {
      expect(after[scope]).not.toBe(before[scope])
    }
    for (const scope of ['feed', 'calendar', 'og', 'manifest', 'sitemap'] as const) {
      expect(after[scope]).toBe(before[scope])
    }
  })

  it('a relevant save moves the feed key and leaves a stale row unreachable', async () => {
    const before = feedParams()
    await set('feed', before, { rss: '<rss/>', atom: '<feed/>' })

    await updateBlogSettingsSection(db, 'content', { feed: { size: 5 } }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    const after = feedParams()
    expect(after.settingsRevision).not.toBe(before.settingsRevision)
    expect(await get('feed', after, zodSchema1)).toBeNull()
    expect(await get('feed', before, zodSchema1)).toBeNull()
  })

  it('an unrelated save keeps feed/calendar rows addressable', async () => {
    const feed = feedParams()
    const calendar = calendarParams()
    const sitemap = { settingsRevision: revisions().sitemap }
    await set('feed', feed, { rss: '<rss/>', atom: '<feed/>' })
    await set('calendar', calendar, Buffer.from('png'))
    await set('sitemap', sitemap, '<urlset/>')

    await updateBlogSettingsSection(db, 'security', { csrf: { enabled: false } }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    await updateBlogSettingsSection(db, 'backup', { retention: { days: 31 } }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })

    expect(await get('feed', feed, zodSchema1)).toEqual({
      rss: '<rss/>',
      atom: '<feed/>',
    })
    expect(await get('calendar', calendar, zodSchema2)).toEqual(Buffer.from('png'))
    expect(await get('sitemap', sitemap, zodSchema3.trim())).toBe('<urlset/>')
  })

  it('drops every settings-derived bucket variant on a real section update', async () => {
    const feed = feedParams()
    const calendar = calendarParams()
    await set('feed', feed, { rss: '<rss/>', atom: '<feed/>' })
    await set('feed', { ...feed, locale: 'en-US' }, { rss: '<rss/>', atom: '<feed/>' })
    await set('calendar', calendar, Buffer.from('png'))
    await set('calendar', { ...calendar, theme: 'dark', locale: 'zh-TW' }, Buffer.from('png'))
    await set(
      'og',
      { slug: 'post-x', title: 'T', summary: 'S', cover: 'C', settingsRevision: revisions().og },
      Buffer.from('png'),
    )
    await set('sitemap', { settingsRevision: revisions().sitemap }, '<urlset/>')
    await set('searchResult', { generation: 1, parts: ['hit'] }, ['tag:1'])

    const result = await updateBlogSettingsSection(db, 'general', { locale: 'zh-TW' }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    expect(result.warnings).toEqual([])

    expect(await get('feed', feed, zodSchema1)).toBeNull()
    expect(await get('feed', { ...feed, locale: 'en-US' }, zodSchema1)).toBeNull()
    expect(await get('calendar', calendar, zodSchema2)).toBeNull()
    expect(await get('calendar', { ...calendar, theme: 'dark', locale: 'zh-TW' }, zodSchema2)).toBeNull()
    expect(await get('searchResult', { generation: 1, parts: ['hit'] }, zodSchema4)).toEqual(['tag:1'])

    for (const bucket of ['feed', 'calendar', 'og', 'sitemap'] as const) {
      expect(await countEntryFiles(bucket)).toBe(0)
    }
  })

  it('does not wait for an in-flight render; the late write cannot reach the new generation', async () => {
    const before = feedParams()
    let settled = false
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const pendingFeed = through('feed', before, zodSchema1, async () => {
      await gate
      settled = true
      return { rss: '<stale/>', atom: '<stale/>' }
    })

    const result = await updateBlogSettingsSection(db, 'general', { locale: 'zh-TW' }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })
    expect(result.warnings).toEqual([])
    expect(settled).toBe(false)

    release()
    await pendingFeed
    await vi.waitFor(async () => {
      expect(await get('feed', before, zodSchema1)).toEqual({
        rss: '<stale/>',
        atom: '<stale/>',
      })
    })

    const after = feedParams()
    expect(after.settingsRevision).not.toBe(before.settingsRevision)
    expect(await get('feed', before, zodSchema1)).toEqual({
      rss: '<stale/>',
      atom: '<stale/>',
    })
    expect(await get('feed', after, zodSchema1)).toBeNull()
  })

  it('routes a bucket-clear failure into the save warning channel', async () => {
    const failure = new Error('cache db unavailable')
    const spy = vi
      .spyOn(await import('@kobato/server/infra/cache/registry'), 'clearLocalizedOutputs')
      .mockImplementationOnce(() => {
        throw failure
      })

    const result = await updateBlogSettingsSection(db, 'general', { locale: 'zh-TW' }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })

    expect(spy).toHaveBeenCalledOnce()
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toMatchObject({ messageKey: 'admin.settings.warnings.sectionChangeFailed' })
  })

  it('does not fabricate a generation counter for the cleared buckets', async () => {
    await set('feed', feedParams(), { rss: '<rss/>', atom: '<feed/>' })
    await updateBlogSettingsSection(db, 'general', { locale: 'zh-CN' }, null, {
      currentBundle: getBlogSettingsBundleSync(),
    })

    for (const bucket of ['feed', 'calendar', 'og', 'sitemap'] as const) {
      expect(existsSync(path.join(resolveCacheRoot(), bucket, '_generation'))).toBe(false)
    }
  })
})

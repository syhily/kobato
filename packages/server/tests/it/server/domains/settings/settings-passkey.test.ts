import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { __clearSectionChangeHandlersForTests } from '@kobato/server/domains/settings/section-changes'
import { DomainError } from '@kobato/server/infra/http/errors'
import { getBlogSettingsBundleSync } from '@kobato/server/infra/settings-holder'
import { clearAllTables, getTestDb } from '@kobato/server/tests/utils/integration-db'
import { beforeEach, describe, expect, it } from 'vitest'

const db = getTestDb()

beforeEach(async () => {
  __clearSectionChangeHandlersForTests()
  await clearAllTables(db)
})

const { updateBlogSettingsSection } = await import('@kobato/server/domains/settings/service')
const { setBlogSettingsBundleForTests } = await import('@kobato/server/tests/utils/blog-settings')

describe('services/settings — passkey domain validation', () => {
  it('rejects passkey enable when website is not set', async () => {
    setBlogSettingsBundleForTests(
      unsafeCast<BlogSettingsBundle>({
        siteIdentity: { title: 'Test', website: '' },
      }),
    )

    await expect(
      updateBlogSettingsSection(db, 'security', { passkey: { enabled: true } }, null, {
        currentBundle: getBlogSettingsBundleSync(),
      }),
    ).rejects.toBeInstanceOf(DomainError)
  })

  it('rejects passkey enable when website is not HTTPS', async () => {
    setBlogSettingsBundleForTests(
      unsafeCast<BlogSettingsBundle>({
        siteIdentity: { title: 'Test', website: 'http://example.com' },
      }),
    )

    await expect(
      updateBlogSettingsSection(db, 'security', { passkey: { enabled: true } }, null, {
        currentBundle: getBlogSettingsBundleSync(),
      }),
    ).rejects.toBeInstanceOf(DomainError)
  })

  it('rejects passkey enable for localhost', async () => {
    setBlogSettingsBundleForTests(
      unsafeCast<BlogSettingsBundle>({
        siteIdentity: { title: 'Test', website: 'https://localhost:3000' },
      }),
    )

    await expect(
      updateBlogSettingsSection(db, 'security', { passkey: { enabled: true } }, null, {
        currentBundle: getBlogSettingsBundleSync(),
      }),
    ).rejects.toBeInstanceOf(DomainError)
  })

  it('rejects passkey enable for 127.0.0.1', async () => {
    setBlogSettingsBundleForTests(
      unsafeCast<BlogSettingsBundle>({
        siteIdentity: { title: 'Test', website: 'https://127.0.0.1' },
      }),
    )

    await expect(
      updateBlogSettingsSection(db, 'security', { passkey: { enabled: true } }, null, {
        currentBundle: getBlogSettingsBundleSync(),
      }),
    ).rejects.toBeInstanceOf(DomainError)
  })

  it('rejects passkey enable for private IPv4 ranges', async () => {
    setBlogSettingsBundleForTests(
      unsafeCast<BlogSettingsBundle>({
        siteIdentity: { title: 'Test', website: 'https://192.168.1.1' },
      }),
    )

    await expect(
      updateBlogSettingsSection(db, 'security', { passkey: { enabled: true } }, null, {
        currentBundle: getBlogSettingsBundleSync(),
      }),
    ).rejects.toBeInstanceOf(DomainError)
  })

  it('allows passkey enable for valid public HTTPS domain', async () => {
    setBlogSettingsBundleForTests(
      unsafeCast<BlogSettingsBundle>({
        siteIdentity: { title: 'Test', website: 'https://example.com' },
      }),
    )

    await expect(
      updateBlogSettingsSection(
        db,
        'security',
        { csrf: { enabled: true, exemptPaths: [] }, passkey: { enabled: true } },
        null,
        { currentBundle: getBlogSettingsBundleSync() },
      ),
    ).resolves.toBeDefined()
  })

  it('allows passkey disable regardless of domain', async () => {
    setBlogSettingsBundleForTests(
      unsafeCast<BlogSettingsBundle>({
        siteIdentity: { title: 'Test', website: '' },
      }),
    )

    await expect(
      updateBlogSettingsSection(
        db,
        'security',
        { csrf: { enabled: true, exemptPaths: [] }, passkey: { enabled: false } },
        null,
      ),
    ).resolves.toBeDefined()
  })

  it('rejects passkey enable for ::1 (IPv6 loopback)', async () => {
    setBlogSettingsBundleForTests(
      unsafeCast<BlogSettingsBundle>({
        siteIdentity: { title: 'Test', website: 'https://[::1]' },
      }),
    )

    await expect(
      updateBlogSettingsSection(db, 'security', { passkey: { enabled: true } }, null, {
        currentBundle: getBlogSettingsBundleSync(),
      }),
    ).rejects.toBeInstanceOf(DomainError)
  })

  it('rejects passkey enable for 10.x private range', async () => {
    setBlogSettingsBundleForTests(
      unsafeCast<BlogSettingsBundle>({
        siteIdentity: { title: 'Test', website: 'https://10.0.0.1' },
      }),
    )

    await expect(
      updateBlogSettingsSection(db, 'security', { passkey: { enabled: true } }, null, {
        currentBundle: getBlogSettingsBundleSync(),
      }),
    ).rejects.toBeInstanceOf(DomainError)
  })

  it('rejects passkey enable for 172.16.x private range', async () => {
    setBlogSettingsBundleForTests(
      unsafeCast<BlogSettingsBundle>({
        siteIdentity: { title: 'Test', website: 'https://172.16.0.1' },
      }),
    )

    await expect(
      updateBlogSettingsSection(db, 'security', { passkey: { enabled: true } }, null, {
        currentBundle: getBlogSettingsBundleSync(),
      }),
    ).rejects.toBeInstanceOf(DomainError)
  })

  it('allows domains starting with fc/fd that are not IPv6', async () => {
    setBlogSettingsBundleForTests(
      unsafeCast<BlogSettingsBundle>({
        siteIdentity: { title: 'Test', website: 'https://fcbarcelona.com' },
      }),
    )

    await expect(
      updateBlogSettingsSection(
        db,
        'security',
        { csrf: { enabled: true, exemptPaths: [] }, passkey: { enabled: true } },
        null,
        { currentBundle: getBlogSettingsBundleSync() },
      ),
    ).resolves.toBeDefined()
  })

  it('rejects IPv6 ULA fc00::1', async () => {
    setBlogSettingsBundleForTests(
      unsafeCast<BlogSettingsBundle>({
        siteIdentity: { title: 'Test', website: 'https://[fc00::1]' },
      }),
    )

    await expect(
      updateBlogSettingsSection(db, 'security', { passkey: { enabled: true } }, null, {
        currentBundle: getBlogSettingsBundleSync(),
      }),
    ).rejects.toBeInstanceOf(DomainError)
  })
})

import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { MetaDescriptor } from 'react-router'

import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { fallbackMessages } from '@kobato/api/floor/i18n/fallback-messages'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { setBlogSettingsBundleForTests } from '@kobato/server/tests/utils/blog-settings'
import { describe, expect, it } from 'vitest'

const uiMessagesZhCN = uiMessagesFor('zh-CN')
const uiMessagesZhTW = uiMessagesFor('zh-TW')

type MetaEntry = MetaDescriptor & Record<string, unknown>

function findByName(meta: MetaEntry[], name: string) {
  return testFixture<MetaEntry | undefined>(meta.find((m) => m.name === name))
}

const rootMatchWithI18n = (
  locale: 'zh-CN' | 'zh-TW',
  bundle: BlogSettingsBundle | null = TEST_BLOG_SETTINGS_BUNDLE,
) => [{ id: 'root', loaderData: { blogSettings: bundle, i18n: { locale, messages: MESSAGES[locale] } } }]

const MESSAGES = {
  'zh-CN': uiMessagesZhCN,
  'zh-TW': uiMessagesZhTW,
}

describe('seo/title-meta — titleMeta', () => {
  it('resolves through matches on client navigation without any snapshot', () => {
    setBlogSettingsBundleForTests(null)
    const meta = testFixture<MetaEntry[]>(titleMeta('meta.title.auth.signin')({ matches: rootMatchWithI18n('zh-CN') }))

    expect(meta[0]?.title).toBe(`用户登陆 - ${TEST_BLOG_SETTINGS_BUNDLE.siteIdentity!.title}`)
  })

  it('uses the shared fallback module for the pre-install title without matches', () => {
    setBlogSettingsBundleForTests(null)
    const meta = testFixture<MetaEntry[]>(titleMeta('meta.title.auth.setup')({ matches: [] }))

    expect(meta[0]).toMatchObject({ title: fallbackMessages['meta.preinstall'] })
    expect(findByName(meta, 'robots')?.content).toBe('noindex,follow')
  })

  it('localizes the pre-install title through matches', () => {
    setBlogSettingsBundleForTests(null)
    const meta = testFixture<MetaEntry[]>(
      titleMeta('meta.title.auth.setup')({
        matches: rootMatchWithI18n('zh-TW', null),
      }),
    )

    expect(meta).toHaveLength(3)
    expect(meta[0]).toMatchObject({ title: '建立網站' })
    expect(findByName(meta, 'robots')?.content).toBe('noindex,follow')
  })
})

// @vitest-environment happy-dom
import type { BlogSettingsBundle, FontsSettings } from '@kobato/api/floor/settings/types'
import type { ReactNode } from 'react'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { useFontsSettings, useFontsSettingsOptional } from '@kobato/sdk/document/blog-settings-context'
import { renderHook } from '@testing-library/react'
import { documentFactsFor } from '@tests/utils/document-facts'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { describe, expect, it } from 'vitest'

import { DocumentProviders } from '@/ui/design/components/document-shell/DocumentProviders'
import { DocumentFactsProvider } from '@/ui/design/lib/document-facts-context'

const FONTS: FontsSettings = {
  og: { family: 'NotoSansCJK' },
  calendar: { family: 'LXGWWenKai' },
  global: ['font-global'],
  post: ['font-post'],
  code: ['font-code'],
}

function renderThroughDocumentProviders<T>(hook: () => T, settings: BlogSettingsBundle | undefined) {
  return renderHook(hook, {
    wrapper: ({ children }: { children: ReactNode }) =>
      wrapWithI18n(
        <DocumentFactsProvider value={documentFactsFor({ settings })}>
          <DocumentProviders>{children}</DocumentProviders>
        </DocumentFactsProvider>,
      ),
  })
}

describe('lib/blog-settings-context — document providers seeding', () => {
  it('seeds the fonts section of the document settings for its readers', () => {
    const settings = { ...TEST_BLOG_SETTINGS_BUNDLE, fonts: FONTS }
    expect(renderThroughDocumentProviders(() => useFontsSettings(), settings).result.current).toBe(FONTS)
    expect(renderThroughDocumentProviders(() => useFontsSettings(), TEST_BLOG_SETTINGS_BUNDLE).result.current).toBe(
      TEST_BLOG_SETTINGS_BUNDLE.fonts,
    )
  })

  it('leaves the optional section undefined when the document settings do not carry it', () => {
    expect(renderThroughDocumentProviders(() => useFontsSettingsOptional(), undefined).result.current).toBeUndefined()
  })

  it('throws a named error when the section has not been seeded', () => {
    expect(() => renderThroughDocumentProviders(() => useFontsSettings(), undefined)).toThrow(/useFontsSettings/)
  })
})

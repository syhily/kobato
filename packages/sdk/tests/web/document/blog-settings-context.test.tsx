import type { BlogSettingsBundle, FontsSettings } from '@kobato/api/floor/settings/types'
import type { ReactNode } from 'react'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import {
  BlogSettingsProvider,
  useFontsSettings,
  useFontsSettingsOptional,
} from '../../../src/document/blog-settings-context'

const FONTS: FontsSettings = {
  og: { family: 'NotoSansCJK' },
  calendar: { family: 'LXGWWenKai' },
  global: ['font-global'],
  post: ['font-post'],
  code: ['font-code'],
}

function renderWithBundle<T>(hook: () => T, bundle: BlogSettingsBundle | undefined) {
  return renderHook(hook, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <BlogSettingsProvider value={bundle}>{children}</BlogSettingsProvider>
    ),
  })
}

describe('lib/blog-settings-context — useFontsSettings', () => {
  it('hands the fonts section of the bundle to its readers untouched', () => {
    const bundle = { ...TEST_BLOG_SETTINGS_BUNDLE, fonts: FONTS }
    expect(renderWithBundle(() => useFontsSettings(), bundle).result.current).toBe(FONTS)
  })

  it('throws a named error when the section has not been seeded', () => {
    expect(() => renderWithBundle(() => useFontsSettings(), { ...TEST_BLOG_SETTINGS_BUNDLE, fonts: null })).toThrow(
      /useFontsSettings/,
    )
    expect(() => renderWithBundle(() => useFontsSettings(), undefined)).toThrow(/useFontsSettings/)
  })
})

describe('lib/blog-settings-context — useFontsSettingsOptional', () => {
  it('is the section once it is seeded', () => {
    const bundle = { ...TEST_BLOG_SETTINGS_BUNDLE, fonts: FONTS }
    expect(renderWithBundle(() => useFontsSettingsOptional(), bundle).result.current).toBe(FONTS)
  })

  it('is undefined without a bundle or when the section has not been seeded', () => {
    expect(
      renderWithBundle(() => useFontsSettingsOptional(), { ...TEST_BLOG_SETTINGS_BUNDLE, fonts: null }).result.current,
    ).toBeUndefined()
    expect(renderWithBundle(() => useFontsSettingsOptional(), undefined).result.current).toBeUndefined()
  })
})

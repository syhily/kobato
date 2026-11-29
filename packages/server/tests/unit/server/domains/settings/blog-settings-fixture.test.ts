import { SECTION_TO_BUNDLE_KEY, SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/base/tests/utils/blog-settings'
import { describe, expect, it } from 'vitest'

describe('contract: blog-settings fixture matches the section registry', () => {
  it('provides a non-null value for every declared section', () => {
    for (const section of SETTINGS_SECTIONS) {
      const key = SECTION_TO_BUNDLE_KEY[section]
      expect(
        TEST_BLOG_SETTINGS_BUNDLE[key],
        `fixture is missing bundle slot '${key}' (section '${section}')`,
      ).not.toBeNull()
    }
  })

  it.each(SETTINGS_SECTIONS)("fixture section '%s' parses against its registry schema", (section) => {
    const meta = SECTION_REGISTRY[section]
    const value = TEST_BLOG_SETTINGS_BUNDLE[SECTION_TO_BUNDLE_KEY[section]]
    const result = meta.schema.safeParse(value)
    expect(result.success ? null : result.error.issues).toBeNull()
  })
})

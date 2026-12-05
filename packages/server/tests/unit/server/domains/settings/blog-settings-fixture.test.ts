import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { BUNDLE_KEYS, SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { describe, expect, it } from 'vitest'

describe('contract: blog-settings fixture matches the section registry', () => {
  it('keys every section by its own name, the general section by its historical siteIdentity slot', () => {
    for (const section of SETTINGS_SECTIONS) {
      expect(SECTION_REGISTRY[section].key).toBe(section === 'general' ? 'siteIdentity' : section)
    }
    expect(new Set(BUNDLE_KEYS).size).toBe(SETTINGS_SECTIONS.length)
  })

  it('provides a non-null value for every declared section', () => {
    for (const section of SETTINGS_SECTIONS) {
      const key = SECTION_REGISTRY[section].key
      expect(
        TEST_BLOG_SETTINGS_BUNDLE[key],
        `fixture is missing bundle slot '${key}' (section '${section}')`,
      ).not.toBeNull()
    }
  })

  it.each(SETTINGS_SECTIONS)("fixture section '%s' parses against its registry schema", (section) => {
    const meta = SECTION_REGISTRY[section]
    const value = TEST_BLOG_SETTINGS_BUNDLE[meta.key]
    const result = meta.schema.safeParse(value)
    expect(result.success ? null : result.error.issues).toBeNull()
  })
})

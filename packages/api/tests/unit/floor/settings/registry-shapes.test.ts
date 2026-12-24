import type { SectionMeta } from '@kobato/api/floor/settings/sections/registry'

import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import {
  BUNDLE_KEYS,
  SECTION_REGISTRY,
  blogSettingsBundleShape,
  sectionAdminOutputSchemas,
  settingsBundleShape,
} from '@kobato/api/floor/settings/sections/registry'
import { describe, expect, it } from 'vitest'
import z from 'zod'

describe('settings section registry derivations', () => {
  it('maps each bundle key to its section schema in section order', () => {
    expect(Object.keys(settingsBundleShape)).toEqual([...BUNDLE_KEYS])
    SETTINGS_SECTIONS.forEach((section) => {
      const meta = SECTION_REGISTRY[section]
      expect(settingsBundleShape[meta.key]).toBe(meta.schema)
    })
  })

  it('wraps every bundle schema in a union with null', () => {
    expect(Object.keys(blogSettingsBundleShape)).toEqual([...BUNDLE_KEYS])
    for (const key of BUNDLE_KEYS) {
      const options = blogSettingsBundleShape[key].options
      expect(options[0]).toBe(settingsBundleShape[key])
      expect(options[1]).toBeInstanceOf(z.ZodNull)
    }
  })

  it('maps each section to its admin output schema, preferring the admin schema', () => {
    expect(Object.keys(sectionAdminOutputSchemas)).toEqual([...SETTINGS_SECTIONS])
    for (const section of SETTINGS_SECTIONS) {
      const meta: SectionMeta = SECTION_REGISTRY[section]
      expect(sectionAdminOutputSchemas[section]).toBe(meta.adminSchema ?? meta.schema)
    }
  })
})

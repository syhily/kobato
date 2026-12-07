import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { Assert, Equals } from '@kobato/api/floor/utils/type-equals'

import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { analyticsSection } from '@kobato/api/floor/settings/sections/analytics'
import { assetsSection } from '@kobato/api/floor/settings/sections/assets'
import { backupSection } from '@kobato/api/floor/settings/sections/backup'
import { cacheSection } from '@kobato/api/floor/settings/sections/cache'
import { commentsSection } from '@kobato/api/floor/settings/sections/comments'
import { contentSection } from '@kobato/api/floor/settings/sections/content'
import { fontsSection } from '@kobato/api/floor/settings/sections/fonts'
import { generalSection } from '@kobato/api/floor/settings/sections/general'
import { limitsSection } from '@kobato/api/floor/settings/sections/limits'
import { mailSection } from '@kobato/api/floor/settings/sections/mail'
import { navigationSection } from '@kobato/api/floor/settings/sections/navigation'
import { newsletterSection } from '@kobato/api/floor/settings/sections/newsletter'
import { observabilitySection } from '@kobato/api/floor/settings/sections/observability'
import { rateLimitSection } from '@kobato/api/floor/settings/sections/rate-limit'
import { securitySection } from '@kobato/api/floor/settings/sections/security'
import { seoSection } from '@kobato/api/floor/settings/sections/seo'
import { sidebarSection } from '@kobato/api/floor/settings/sections/sidebar'
import { socialsSection } from '@kobato/api/floor/settings/sections/socials'
import { webmentionsSection } from '@kobato/api/floor/settings/sections/webmentions'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import z from 'zod'

export interface SectionMeta<S extends z.ZodType = z.ZodType, A extends z.ZodType = z.ZodType> {
  scope: string
  key: string
  schema: S
  writeSchema?: z.ZodType
  adminSchema?: A
  defaults: Record<string, unknown> | null
}

export const SECTION_REGISTRY = {
  general: generalSection,
  assets: assetsSection,
  navigation: navigationSection,
  socials: socialsSection,
  content: contentSection,
  sidebar: sidebarSection,
  comments: commentsSection,
  webmentions: webmentionsSection,
  seo: seoSection,
  mail: mailSection,
  newsletter: newsletterSection,
  cache: cacheSection,
  rateLimit: rateLimitSection,
  fonts: fontsSection,
  backup: backupSection,
  limits: limitsSection,
  analytics: analyticsSection,
  security: securitySection,
  observability: observabilitySection,
} as const satisfies Record<SettingsSection, SectionMeta>

export const SETTINGS_SCOPE_PREFIX = 'blog.'

export type BundleKey = (typeof SECTION_REGISTRY)[SettingsSection]['key']

type SectionBundleKeys = { [Section in SettingsSection]: (typeof SECTION_REGISTRY)[Section]['key'] }

type BundleKeyOwners = {
  [Key in BundleKey]: {
    [Section in SettingsSection]: SectionBundleKeys[Section] extends Key ? Section : never
  }[SettingsSection]
}

type _bundleKeysAreOnePerSection = Assert<
  {
    [Section in SettingsSection]: BundleKeyOwners[SectionBundleKeys[Section]] extends Section ? true : false
  }[SettingsSection]
>

type SettingsBundleShape = {
  [
    Section in SettingsSection as (typeof SECTION_REGISTRY)[Section]['key']
  ]: (typeof SECTION_REGISTRY)[Section]['schema']
}

type _bundleShapeKeysEqualBundleKeys = Assert<Equals<keyof SettingsBundleShape, BundleKey>>

type BlogSettingsBundleShape = {
  [Key in BundleKey]: z.ZodUnion<readonly [SettingsBundleShape[Key], z.ZodNull]>
}

type SectionAdminOutputSchema<Section extends SettingsSection> = (typeof SECTION_REGISTRY)[Section] extends {
  adminSchema: infer Schema extends z.ZodType
}
  ? Schema
  : (typeof SECTION_REGISTRY)[Section]['schema']

type SectionAdminOutputSchemas = {
  [Section in SettingsSection]: SectionAdminOutputSchema<Section>
}[SettingsSection]

export const BUNDLE_KEYS: readonly BundleKey[] = SETTINGS_SECTIONS.map((section) => SECTION_REGISTRY[section].key)

export function sectionFromScope(scope: string): SettingsSection | null {
  for (const section of SETTINGS_SECTIONS) {
    if (SECTION_REGISTRY[section].scope === scope) {
      return section
    }
  }
  return null
}

export function adminSchemaOf(section: SettingsSection): z.ZodType {
  const meta: SectionMeta = SECTION_REGISTRY[section]
  return meta.adminSchema ?? meta.schema
}

export const settingsBundleShape = unsafeCast<SettingsBundleShape>(
  Object.fromEntries(
    SETTINGS_SECTIONS.map((section) => [SECTION_REGISTRY[section].key, SECTION_REGISTRY[section].schema] as const),
  ),
)

const blogBundleEntries: [BundleKey, z.ZodType][] = []

for (const key of BUNDLE_KEYS) {
  // oxlint-disable-next-line zod/no-dynamic-schema-value -- the union is derived from settingsBundleShape so a key cannot be half-added
  blogBundleEntries.push([key, z.union([settingsBundleShape[key], z.null()])])
}

export const blogSettingsBundleShape = unsafeCast<BlogSettingsBundleShape>(Object.fromEntries(blogBundleEntries))

export const sectionAdminOutputSchemas = unsafeCast<readonly SectionAdminOutputSchemas[]>(
  SETTINGS_SECTIONS.map(adminSchemaOf),
)

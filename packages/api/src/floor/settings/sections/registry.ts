import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { Assert } from '@kobato/api/floor/utils/type-equals'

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

export const settingsBundleShape = {
  siteIdentity: SECTION_REGISTRY.general.schema,
  assets: SECTION_REGISTRY.assets.schema,
  navigation: SECTION_REGISTRY.navigation.schema,
  socials: SECTION_REGISTRY.socials.schema,
  content: SECTION_REGISTRY.content.schema,
  sidebar: SECTION_REGISTRY.sidebar.schema,
  comments: SECTION_REGISTRY.comments.schema,
  webmentions: SECTION_REGISTRY.webmentions.schema,
  seo: SECTION_REGISTRY.seo.schema,
  mail: SECTION_REGISTRY.mail.schema,
  newsletter: SECTION_REGISTRY.newsletter.schema,
  cache: SECTION_REGISTRY.cache.schema,
  rateLimit: SECTION_REGISTRY.rateLimit.schema,
  fonts: SECTION_REGISTRY.fonts.schema,
  backup: SECTION_REGISTRY.backup.schema,
  limits: SECTION_REGISTRY.limits.schema,
  analytics: SECTION_REGISTRY.analytics.schema,
  security: SECTION_REGISTRY.security.schema,
  observability: SECTION_REGISTRY.observability.schema,
} satisfies Record<BundleKey, z.ZodType>

export const blogSettingsBundleShape = {
  siteIdentity: z.union([settingsBundleShape.siteIdentity, z.null()]),
  assets: z.union([settingsBundleShape.assets, z.null()]),
  navigation: z.union([settingsBundleShape.navigation, z.null()]),
  socials: z.union([settingsBundleShape.socials, z.null()]),
  content: z.union([settingsBundleShape.content, z.null()]),
  sidebar: z.union([settingsBundleShape.sidebar, z.null()]),
  comments: z.union([settingsBundleShape.comments, z.null()]),
  webmentions: z.union([settingsBundleShape.webmentions, z.null()]),
  seo: z.union([settingsBundleShape.seo, z.null()]),
  mail: z.union([settingsBundleShape.mail, z.null()]),
  newsletter: z.union([settingsBundleShape.newsletter, z.null()]),
  cache: z.union([settingsBundleShape.cache, z.null()]),
  rateLimit: z.union([settingsBundleShape.rateLimit, z.null()]),
  fonts: z.union([settingsBundleShape.fonts, z.null()]),
  backup: z.union([settingsBundleShape.backup, z.null()]),
  limits: z.union([settingsBundleShape.limits, z.null()]),
  analytics: z.union([settingsBundleShape.analytics, z.null()]),
  security: z.union([settingsBundleShape.security, z.null()]),
  observability: z.union([settingsBundleShape.observability, z.null()]),
} satisfies Record<BundleKey, z.ZodType>

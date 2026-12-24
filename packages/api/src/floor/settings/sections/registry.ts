import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SectionAdminOutput } from '@kobato/api/floor/settings/types'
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

type SettingsBundleShape = {
  [
    Section in SettingsSection as (typeof SECTION_REGISTRY)[Section]['key']
  ]: (typeof SECTION_REGISTRY)[Section]['schema']
}

type BlogSettingsBundleShape = {
  [Key in BundleKey]: z.ZodUnion<readonly [SettingsBundleShape[Key], z.ZodNull]>
}

export const BUNDLE_KEYS: readonly BundleKey[] = SETTINGS_SECTIONS.map((section) => SECTION_REGISTRY[section].key)

export function sectionFromScope(scope: string): SettingsSection | null {
  for (const section of SETTINGS_SECTIONS) {
    if (SECTION_REGISTRY[section].scope === scope) {
      return section
    }
  }
  return null
}

export const settingsBundleShape = {
  siteIdentity: generalSection.schema,
  assets: assetsSection.schema,
  navigation: navigationSection.schema,
  socials: socialsSection.schema,
  content: contentSection.schema,
  sidebar: sidebarSection.schema,
  comments: commentsSection.schema,
  webmentions: webmentionsSection.schema,
  seo: seoSection.schema,
  mail: mailSection.schema,
  newsletter: newsletterSection.schema,
  cache: cacheSection.schema,
  rateLimit: rateLimitSection.schema,
  fonts: fontsSection.schema,
  backup: backupSection.schema,
  limits: limitsSection.schema,
  analytics: analyticsSection.schema,
  security: securitySection.schema,
  observability: observabilitySection.schema,
} satisfies SettingsBundleShape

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
} satisfies BlogSettingsBundleShape

export const sectionAdminOutputSchemas = {
  general: generalSection.schema,
  assets: assetsSection.adminSchema,
  navigation: navigationSection.schema,
  socials: socialsSection.schema,
  content: contentSection.schema,
  sidebar: sidebarSection.schema,
  comments: commentsSection.adminSchema,
  webmentions: webmentionsSection.schema,
  seo: seoSection.schema,
  mail: mailSection.adminSchema,
  newsletter: newsletterSection.schema,
  cache: cacheSection.schema,
  rateLimit: rateLimitSection.schema,
  fonts: fontsSection.schema,
  backup: backupSection.adminSchema,
  limits: limitsSection.schema,
  analytics: analyticsSection.schema,
  security: securitySection.schema,
  observability: observabilitySection.schema,
} satisfies { [Section in SettingsSection]: z.ZodType }

export const typedSectionAdminSchemas: { [Section in SettingsSection]: z.ZodType<SectionAdminOutput<Section>> } =
  sectionAdminOutputSchemas

export const adminSettingsBundleShape = {
  siteIdentity: sectionAdminOutputSchemas.general,
  assets: sectionAdminOutputSchemas.assets,
  navigation: sectionAdminOutputSchemas.navigation,
  socials: sectionAdminOutputSchemas.socials,
  content: sectionAdminOutputSchemas.content,
  sidebar: sectionAdminOutputSchemas.sidebar,
  comments: sectionAdminOutputSchemas.comments,
  webmentions: sectionAdminOutputSchemas.webmentions,
  seo: sectionAdminOutputSchemas.seo,
  mail: sectionAdminOutputSchemas.mail,
  newsletter: sectionAdminOutputSchemas.newsletter,
  cache: sectionAdminOutputSchemas.cache,
  rateLimit: sectionAdminOutputSchemas.rateLimit,
  fonts: sectionAdminOutputSchemas.fonts,
  backup: sectionAdminOutputSchemas.backup,
  limits: sectionAdminOutputSchemas.limits,
  analytics: sectionAdminOutputSchemas.analytics,
  security: sectionAdminOutputSchemas.security,
  observability: sectionAdminOutputSchemas.observability,
} as const

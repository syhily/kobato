import type { BlogSettingsBundle, SettingsBundle } from '@kobato/api/floor/settings/types'

import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import z from 'zod'

const settingsBundleShape = {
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
}

export const settingsBundleSchema: z.ZodType<SettingsBundle> = z.object(settingsBundleShape)

const blogSettingsBundleShape = {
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
}

export const blogSettingsBundleSchema: z.ZodType<BlogSettingsBundle> = z.object(blogSettingsBundleShape)

import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { z } from 'zod'

import { SECTION_TO_BUNDLE_KEY } from '@kobato/api/floor/settings/sections'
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
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { securitySection } from '@kobato/api/floor/settings/sections/security'
import { seoSection } from '@kobato/api/floor/settings/sections/seo'
import { sidebarSection } from '@kobato/api/floor/settings/sections/sidebar'
import { socialsSection } from '@kobato/api/floor/settings/sections/socials'
import { webmentionsSection } from '@kobato/api/floor/settings/sections/webmentions'

export type SiteIdentitySettings = z.infer<typeof generalSection.schema>
export type NavigationSettings = z.infer<typeof navigationSection.schema>
export type SocialsSettings = z.infer<typeof socialsSection.schema>
export type ContentSettings = z.infer<typeof contentSection.schema>
export type SidebarSettings = z.infer<typeof sidebarSection.schema>
export type CommentsSettings = z.infer<typeof commentsSection.schema>
export type WebmentionsSettings = z.infer<typeof webmentionsSection.schema>
export type SeoSettings = z.infer<typeof seoSection.schema>
export type MailSettings = z.infer<typeof mailSection.schema>
export type NewsletterSettings = z.infer<typeof newsletterSection.schema>
export type CacheSettings = z.infer<typeof cacheSection.schema>
export type RateLimitSettings = z.infer<typeof rateLimitSection.schema>
export type FontsSettings = z.infer<typeof fontsSection.schema>
export type AssetsSettings = z.infer<typeof assetsSection.schema>
export type BackupSettings = z.infer<typeof backupSection.schema>
export type LimitsSettings = z.infer<typeof limitsSection.schema>
export type AnalyticsSettings = z.infer<typeof analyticsSection.schema>
export type SecuritySettings = z.infer<typeof securitySection.schema>
export type ObservabilitySettings = z.infer<typeof observabilitySection.schema>

export type NavigationItem = NavigationSettings['navigation']['sideNav'][number]
export type FooterNavItem = NavigationSettings['navigation']['footerNav'][number]
export type FooterNavItemType = FooterNavItem['type']
export type SocialItem = SocialsSettings['socials'][number]
export type SidebarWidget = SidebarSettings['sidebar']['widgets'][number]
export type SidebarWidgetType = SidebarWidget['type']
export type DailyQuoteSource = SidebarSettings['sidebar']['dailyQuote']['source']
export type CustomQuote = SidebarSettings['sidebar']['dailyQuote']['customQuotes'][number]
export type SiteAssetBranding = NonNullable<AssetsSettings['branding']>
export type BrandingObjectRef = NonNullable<SiteAssetBranding['faviconSvg']>
export type StorageDriver = BrandingObjectRef['driver']
export type RateLimitBucket = RateLimitSettings['signIn']

export interface SecretMasks {
  mailSmtpPassMask: string | null
  mailMailgunApiKeyMask: string | null
  assetsSecretAccessKeyMask: string | null
  commentsGithubTokenMask: string | null
  backupEncryptionPasswordMask: string | null
  observabilityPasswordMask: string | null
  observabilityRumClientTokenMask: string | null
}

export type BlogSettingsBundle = {
  [Section in SettingsSection as (typeof SECTION_TO_BUNDLE_KEY)[Section]]: z.infer<
    (typeof SECTION_REGISTRY)[Section]['schema']
  > | null
}

export type SettingsBundle = {
  [K in keyof BlogSettingsBundle]-?: NonNullable<BlogSettingsBundle[K]>
}

type DeepPartial<T> = T extends readonly (infer Item)[]
  ? DeepPartial<Item>[]
  : T extends object
    ? { [Key in keyof T]?: DeepPartial<T[Key]> }
    : T

export type SettingsSectionPatch<Section extends SettingsSection> = DeepPartial<
  NonNullable<BlogSettingsBundle[(typeof SECTION_TO_BUNDLE_KEY)[Section]]>
>

import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type z from 'zod'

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

export type SiteIdentitySettings = z.output<typeof generalSection.schema>
export type NavigationSettings = z.output<typeof navigationSection.schema>
export type SocialsSettings = z.output<typeof socialsSection.schema>
export type ContentSettings = z.output<typeof contentSection.schema>
export type SidebarSettings = z.output<typeof sidebarSection.schema>
export type CommentsSettings = z.output<typeof commentsSection.schema>
export type WebmentionsSettings = z.output<typeof webmentionsSection.schema>
export type SeoSettings = z.output<typeof seoSection.schema>
export type MailSettings = z.output<typeof mailSection.schema>
export type NewsletterSettings = z.output<typeof newsletterSection.schema>
export type CacheSettings = z.output<typeof cacheSection.schema>
export type RateLimitSettings = z.output<typeof rateLimitSection.schema>
export type FontsSettings = z.output<typeof fontsSection.schema>
export type AssetsSettings = z.output<typeof assetsSection.schema>
export type BackupSettings = z.output<typeof backupSection.schema>
export type LimitsSettings = z.output<typeof limitsSection.schema>
export type AnalyticsSettings = z.output<typeof analyticsSection.schema>
export type SecuritySettings = z.output<typeof securitySection.schema>
export type ObservabilitySettings = z.output<typeof observabilitySection.schema>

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
  [Section in SettingsSection as (typeof SECTION_TO_BUNDLE_KEY)[Section]]: z.output<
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

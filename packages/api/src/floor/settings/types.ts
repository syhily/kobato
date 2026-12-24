import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SECTION_REGISTRY, sectionAdminOutputSchemas } from '@kobato/api/floor/settings/sections/registry'
import type z from 'zod'

type SectionOutput<Section extends SettingsSection> = z.output<(typeof SECTION_REGISTRY)[Section]['schema']>

export type SectionAdminOutput<Section extends SettingsSection> = z.output<(typeof sectionAdminOutputSchemas)[Section]>

export type SiteIdentitySettings = SectionOutput<'general'>
export type NavigationSettings = SectionOutput<'navigation'>
export type SocialsSettings = SectionOutput<'socials'>
export type ContentSettings = SectionOutput<'content'>
export type SidebarSettings = SectionOutput<'sidebar'>
export type CommentsSettings = SectionOutput<'comments'>
export type WebmentionsSettings = SectionOutput<'webmentions'>
export type SeoSettings = SectionOutput<'seo'>
export type MailSettings = SectionOutput<'mail'>
export type NewsletterSettings = SectionOutput<'newsletter'>
export type CacheSettings = SectionOutput<'cache'>
export type RateLimitSettings = SectionOutput<'rateLimit'>
export type FontsSettings = SectionOutput<'fonts'>
export type AssetsSettings = SectionOutput<'assets'>
export type BackupSettings = SectionOutput<'backup'>
export type LimitsSettings = SectionOutput<'limits'>
export type AnalyticsSettings = SectionOutput<'analytics'>
export type SecuritySettings = SectionOutput<'security'>
export type ObservabilitySettings = SectionOutput<'observability'>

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

export type BlogSettingsBundle = {
  [Section in SettingsSection as (typeof SECTION_REGISTRY)[Section]['key']]: SectionOutput<Section> | null
}

export type SettingsBundle = {
  [K in keyof BlogSettingsBundle]-?: NonNullable<BlogSettingsBundle[K]>
}

export type AdminSettingsBundle = {
  [Section in SettingsSection as (typeof SECTION_REGISTRY)[Section]['key']]: SectionAdminOutput<Section>
}

type DeepPartial<T> = T extends readonly (infer Item)[]
  ? DeepPartial<Item>[]
  : T extends object
    ? { [Key in keyof T]?: DeepPartial<T[Key]> }
    : T

export type SettingsSectionPatch<Section extends SettingsSection> = DeepPartial<
  NonNullable<BlogSettingsBundle[(typeof SECTION_REGISTRY)[Section]['key']]>
>

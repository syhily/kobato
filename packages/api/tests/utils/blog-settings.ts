import type { AdminSettingsBootstrapOutput } from '@kobato/api/contracts/admin/settings'
import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { BlogSettingsBundle, SettingsBundle } from '@kobato/api/floor/settings/types'

import { fullSettingsBundleSchema } from '@kobato/api/contracts/admin/settings'
import { projectAdminSettingsBundle } from '@kobato/api/floor/settings/projection'
import { rateLimitDefaults } from '@kobato/api/floor/settings/rate-limit-defaults'
import { analyticsDefaults } from '@kobato/api/floor/settings/sections/analytics'
import { backupDefaults } from '@kobato/api/floor/settings/sections/backup'
import { cacheDefaults } from '@kobato/api/floor/settings/sections/cache'
import { limitsDefaults } from '@kobato/api/floor/settings/sections/limits'
import { mailDefaults } from '@kobato/api/floor/settings/sections/mail'
import { newsletterDefaults } from '@kobato/api/floor/settings/sections/newsletter'
import { observabilityDefaults } from '@kobato/api/floor/settings/sections/observability'
import { securityDefaults } from '@kobato/api/floor/settings/sections/security'
import { seoDefaults } from '@kobato/api/floor/settings/sections/seo'

export const TEST_SECRET_MASKS: SecretMasks = {
  mailSmtpPassMask: null,
  mailMailgunApiKeyMask: null,
  assetsSecretAccessKeyMask: null,
  commentsGithubTokenMask: null,
  backupEncryptionPasswordMask: null,
  observabilityPasswordMask: null,
  observabilityRumClientTokenMask: null,
}

export function testAdminBootstrapOutput(
  bundle: SettingsBundle = fullSettingsBundleSchema.parse(TEST_BLOG_SETTINGS_BUNDLE),
  masks: SecretMasks = TEST_SECRET_MASKS,
): AdminSettingsBootstrapOutput {
  return {
    bundle: projectAdminSettingsBundle(bundle, masks),
    timeZones: ['Asia/Shanghai', 'UTC'],
    masks,
  }
}

export const TEST_BLOG_SETTINGS_BUNDLE: BlogSettingsBundle = {
  siteIdentity: {
    title: '且听书吟',
    titleSeparator: '-',
    description: '诗与梦想的远方',
    website: 'https://example.com',
    keywords: ['雨帆', '且听书吟', 'syhily', 'kobato', 'こばと'],
    author: { name: '雨帆', email: 'syhily@gmail.com', url: 'https://example.com' },
    locale: 'zh-CN',
    timeZone: 'Asia/Shanghai',
    timeFormat: 'yyyy-MM-dd',
    initialYear: 2011,
    icpNo: '皖ICP备2021002315号-2',
  },
  assets: {
    asset: { host: 'assets.example.com', scheme: 'https' },
    storage: {
      enabled: true,
      endpoint: 'https://s3.example.com',
      region: 'auto',
      bucket: 'kobato-test',
      accessKeyId: 'AKIA-TEST',
      secretAccessKey: 'secret-test',
      forcePathStyle: false,
      urlTemplate: '',
    },
    upload: { maxBytes: 8 * 1024 * 1024, jpegQuality: 82 },
  },
  navigation: {
    navigation: {
      sideNav: [
        { text: '首页', link: '/' },
        { text: '分类', link: '/categories' },
        { text: '归档', link: '/archives' },
        { text: '关于', link: '/about' },
        { text: '留言', link: '/guestbook' },
        { text: '友链', link: '/links' },
      ],
      footerNav: [],
    },
  },
  socials: {
    socials: [
      { name: 'GitHub', network: 'github', type: 'link', link: 'https://github.com/syhily' },
      { name: 'X', network: 'x', type: 'link', link: 'https://x.com/amehochan' },
      {
        name: 'Yufan Sheng',
        network: 'wechat',
        type: 'qrcode',
        title: '扫码加我微信好友',
        link: 'https://u.wechat.com/EBpmuKmrVz4YVFnoCJdnruA',
      },
    ],
  },
  content: {
    pagination: { posts: 6, category: 7, tags: 7, search: 7 },
    feed: { full: true, size: 20 },
    post: { sort: 'desc', sortBy: 'publishedAt', featureEnabled: false },
    footnotes: { sectionTitle: '尾声礼记' },
  },
  sidebar: {
    sidebar: {
      widgets: [
        { type: 'search', enabled: true },
        { type: 'recentPosts', enabled: true, count: 5 },
        { type: 'recentComments', enabled: true, count: 5 },
        { type: 'randomTags', enabled: true, count: 10 },
        { type: 'todayCalendar', enabled: true },
      ],
      dailyQuote: { source: 'shanbay', customQuotes: [] },
    },
  },
  comments: {
    comments: {
      size: 10,
      avatar: { mirror: 'https://gravatar.loli.net/avatar', sources: ['qq', 'github', 'gravatar'] },
      tokenTtlSeconds: 1800,
    },
  },
  webmentions: {
    webmention: { receiveEnabled: true, displayOnPosts: true },
  },
  seo: seoDefaults,
  mail: mailDefaults,
  newsletter: newsletterDefaults,
  cache: {
    cache: {
      og: { ...cacheDefaults.cache.og, ttlSeconds: 60 * 60 * 24 * 7 },
      calendar: { ...cacheDefaults.cache.calendar, ttlSeconds: 60 * 60 * 24 },
      avatar: { ...cacheDefaults.cache.avatar, ttlSeconds: 60 * 60 * 24 * 7 },

      searchResult: { ...cacheDefaults.cache.searchResult },
    },
  },
  rateLimit: rateLimitDefaults,
  fonts: {
    og: { family: '' },
    calendar: { family: '' },
    global: [],
    post: [],
    code: [],
  },
  backup: backupDefaults,
  limits: limitsDefaults,
  analytics: analyticsDefaults,
  security: {
    ...securityDefaults,
    csrf: { ...securityDefaults.csrf, exemptPaths: [...securityDefaults.csrf.exemptPaths] },
    cors: { ...securityDefaults.cors, origins: [...securityDefaults.cors.origins] },
  },
  observability: observabilityDefaults,
}

export function seedAdminBootstrapSection(
  queryClient: {
    getQueryData: (queryKey: readonly unknown[]) => AdminSettingsBootstrapOutput | undefined
    setQueryData: (
      queryKey: readonly unknown[],
      updater: (old: AdminSettingsBootstrapOutput | undefined) => AdminSettingsBootstrapOutput,
    ) => unknown
  },
  queryKey: readonly unknown[],
  bundleKey: keyof AdminSettingsBootstrapOutput['bundle'],
  slice: unknown,
): void {
  queryClient.setQueryData(queryKey, (old) => {
    const base = old ?? testAdminBootstrapOutput()
    const nextBundle: AdminSettingsBootstrapOutput['bundle'] = Object.assign({}, base.bundle, { [bundleKey]: slice })
    return { ...base, bundle: nextBundle }
  })
}

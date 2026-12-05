export const SETTINGS_SECTIONS = [
  'general',
  'assets',
  'navigation',
  'socials',
  'content',
  'sidebar',
  'comments',
  'webmentions',
  'seo',
  'mail',
  'newsletter',
  'cache',
  'rateLimit',
  'fonts',
  'backup',
  'limits',
  'analytics',
  'security',
  'observability',
] as const

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]

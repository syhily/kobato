import type { BundleKey, SettingsSection } from '@kobato/api/floor/settings/sections'
import type { z } from 'zod'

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

export interface SectionMeta<S extends z.ZodType = z.ZodType> {
  scope: string
  schema: S
  writeSchema?: z.ZodType
  key: BundleKey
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

export function sectionFromScope(scope: string): SettingsSection | null {
  for (const section of SETTINGS_SECTIONS) {
    if (SECTION_REGISTRY[section].scope === scope) {
      return section
    }
  }
  return null
}

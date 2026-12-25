import type { BlogSettingsBundle, SiteIdentitySettings } from '@kobato/api/floor/settings/types'
import type { ServerTranslator } from '@kobato/server/infra/i18n'

import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'
import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { createServerTranslator } from '@kobato/server/infra/i18n'

export interface EmailEnv {
  bundle: BlogSettingsBundle
  site: SiteIdentitySettings
  t: ServerTranslator
}

export function emailEnvFromSettings(settings: BlogSettingsBundle | null | undefined): EmailEnv | null {
  if (settings === null || settings === undefined) {
    return null
  }
  const site = requireBlogSettingsSection('siteIdentity', settings)
  return {
    bundle: settings,
    site,
    t: createServerTranslator(site.locale ?? DEFAULT_LOCALE),
  }
}

export function requireEmailEnv(settings: BlogSettingsBundle | null | undefined): EmailEnv {
  const env = emailEnvFromSettings(settings)
  if (env === null) {
    throw new Error('Email settings are not available: pass the request or runtime settings bundle')
  }
  return env
}

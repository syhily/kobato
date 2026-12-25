import type { BlogSettingsBundle, SiteIdentitySettings } from '@kobato/api/floor/settings/types'
import type { MailTransport } from '@kobato/server/infra/email/types'
import type { ServerTranslator } from '@kobato/server/infra/i18n'

import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'
import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { createMailTransportResolver } from '@kobato/server/infra/email/transport-factory'
import { createServerTranslator } from '@kobato/server/infra/i18n'

const defaultResolveTransport = createMailTransportResolver()

export interface EmailEnv {
  bundle: BlogSettingsBundle
  site: SiteIdentitySettings
  t: ServerTranslator
  transport: (mail: NonNullable<BlogSettingsBundle['mail']>['mail']) => MailTransport
}

export function emailEnvFromSettings(
  settings: BlogSettingsBundle | null | undefined,
  resolveTransport: EmailEnv['transport'] = defaultResolveTransport,
): EmailEnv | null {
  if (settings === null || settings === undefined) {
    return null
  }
  const site = requireBlogSettingsSection('siteIdentity', settings)
  return {
    bundle: settings,
    site,
    t: createServerTranslator(site.locale ?? DEFAULT_LOCALE),
    transport: resolveTransport,
  }
}

export function requireEmailEnv(
  settings: BlogSettingsBundle | null | undefined,
  resolveTransport?: EmailEnv['transport'],
): EmailEnv {
  const env = emailEnvFromSettings(settings, resolveTransport)
  if (env === null) {
    throw new Error('Email settings are not available: pass the request or runtime settings bundle')
  }
  return env
}

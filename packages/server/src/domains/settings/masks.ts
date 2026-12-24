import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { fromKeyValues } from '@kobato/api/floor/utils/type-guards'
import { SECRET_FIELDS } from '@kobato/server/floor/settings/secrets'

export function computeSecretMasks(bundle: BlogSettingsBundle): SecretMasks {
  return fromKeyValues(
    SECRET_FIELDS.map((config) => {
      const value = config.read(bundle)
      return [config.maskKey, typeof value === 'string' && value !== '' ? value.slice(-4) : null] as const
    }),
  )
}

export function redactSecretsFromBundle(bundle: BlogSettingsBundle): BlogSettingsBundle {
  let redacted: BlogSettingsBundle = { ...bundle }
  for (const config of SECRET_FIELDS) {
    redacted = config.redact(redacted)
  }
  return redacted
}

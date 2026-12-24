import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { fromKeyValues } from '@kobato/api/floor/utils/type-guards'
import { blankSecretValueInPlace, SECRET_FIELDS } from '@kobato/server/floor/settings/secrets'

export function computeSecretMasks(bundle: BlogSettingsBundle): SecretMasks {
  return fromKeyValues(
    SECRET_FIELDS.map((config) => {
      const value = config.read(bundle)
      return [config.maskKey, typeof value === 'string' && value !== '' ? value.slice(-4) : null] as const
    }),
  )
}

export function redactSecretsFromBundle(bundle: BlogSettingsBundle): BlogSettingsBundle {
  const redacted = structuredClone(bundle)
  for (const { bundleKey, path, field } of SECRET_FIELDS) {
    blankSecretValueInPlace(redacted, bundleKey, path, field)
  }
  return redacted
}

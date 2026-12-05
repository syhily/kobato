import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { SECRET_FIELDS } from '@kobato/server/floor/settings/secrets'

export function computeSecretMasks(bundle: BlogSettingsBundle): SecretMasks {
  return unsafeCast<SecretMasks>(
    Object.fromEntries(
      SECRET_FIELDS.map((config) => {
        const value = config.read(bundle)
        return [config.maskKey, typeof value === 'string' && value !== '' ? value.slice(-4) : null]
      }),
    ),
  )
}

export function redactSecretsFromBundle(bundle: BlogSettingsBundle): BlogSettingsBundle {
  let redacted: BlogSettingsBundle = { ...bundle }
  for (const config of SECRET_FIELDS) {
    redacted = config.redact(redacted)
  }
  return redacted
}

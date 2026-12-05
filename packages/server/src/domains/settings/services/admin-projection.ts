import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import {
  projectAssetsForAdmin,
  projectBackupForAdmin,
  projectCommentsForAdmin,
  projectMailForAdmin,
} from '@kobato/api/floor/settings/projection'
import { adminSchemaOf, SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { redactSecretsFromBundle } from '@kobato/server/domains/settings/services/masks'
import { descriptorFor, DomainError, zodIssueText } from '@kobato/server/infra/http/errors'

function requireBundleSection<K extends keyof BlogSettingsBundle>(
  bundle: BlogSettingsBundle,
  key: K,
): NonNullable<BlogSettingsBundle[K]> {
  const value = bundle[key]
  if (value === null) {
    throw new DomainError(
      'INTERNAL_SERVER_ERROR',
      descriptorFor('admin.settings.errors.incompleteSections', { sections: key }),
    )
  }
  return value
}

export function projectSectionForAdmin(
  section: SettingsSection,
  bundle: BlogSettingsBundle,
  masks: SecretMasks,
): unknown {
  const redacted = redactSecretsFromBundle(bundle)
  let projected: unknown
  if (section === 'assets') {
    projected = projectAssetsForAdmin(requireBundleSection(redacted, 'assets'), masks.assetsSecretAccessKeyMask)
  } else if (section === 'mail') {
    projected = projectMailForAdmin(requireBundleSection(redacted, 'mail'), {
      smtpPassMask: masks.mailSmtpPassMask,
      mailgunApiKeyMask: masks.mailMailgunApiKeyMask,
    })
  } else if (section === 'comments') {
    projected = projectCommentsForAdmin(requireBundleSection(redacted, 'comments'), masks.commentsGithubTokenMask)
  } else if (section === 'backup') {
    projected = projectBackupForAdmin(requireBundleSection(redacted, 'backup'), masks.backupEncryptionPasswordMask)
  } else {
    projected = redacted[SECTION_REGISTRY[section].key]
  }

  const result = adminSchemaOf(section).safeParse(projected)
  if (!result.success) {
    const first = result.error.issues[0]
    throw new DomainError(
      'INTERNAL_SERVER_ERROR',
      descriptorFor('admin.settings.errors.projectionInvalid', {
        section,
        path: first !== undefined && first.path.length > 0 ? first.path.join('.') : '<root>',
        message: first === undefined ? '' : zodIssueText(first),
      }),
    )
  }
  return result.data
}

import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { BlogSettingsBundle, SecretMasks } from '@kobato/api/floor/settings/types'
import type { z } from 'zod'

import {
  assetsLoaderShapeSchema,
  backupLoaderShapeSchema,
  commentsLoaderShapeSchema,
  mailLoaderShapeSchema,
  projectAssetsForAdmin,
  projectBackupForAdmin,
  projectCommentsForAdmin,
  projectMailForAdmin,
} from '@kobato/api/floor/settings/projection'
import { SECTION_TO_BUNDLE_KEY } from '@kobato/api/floor/settings/sections'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { redactSecretsFromBundle } from '@kobato/server/domains/settings/services/masks'
import { descriptorFor, DomainError, messageDescriptor } from '@kobato/server/infra/http/errors'

const SECTION_OUTPUT_SCHEMAS: Partial<Record<SettingsSection, z.ZodType>> = {
  assets: assetsLoaderShapeSchema,
  mail: mailLoaderShapeSchema,
  comments: commentsLoaderShapeSchema,
  backup: backupLoaderShapeSchema,
}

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
    projected = redacted[SECTION_TO_BUNDLE_KEY[section]]
  }

  const schema = SECTION_OUTPUT_SCHEMAS[section] ?? SECTION_REGISTRY[section].schema
  const result = schema.safeParse(projected)
  if (!result.success) {
    const first = result.error.issues[0]
    throw new DomainError(
      'INTERNAL_SERVER_ERROR',
      descriptorFor('admin.settings.errors.projectionInvalid', {
        section,
        path: first !== undefined && first.path.length > 0 ? first.path.join('.') : '<root>',
        message: first === undefined ? '' : messageDescriptor(first.message).fallbackMessage,
      }),
    )
  }
  return result.data
}

import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { adminSchemaOf, SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { SECTION_BEHAVIOURS } from '@kobato/server/domains/settings/sections/behaviours'
import { redactSecretsFromBundle } from '@kobato/server/domains/settings/services/masks'
import { descriptorFor, DomainError, zodIssueText } from '@kobato/server/infra/http/errors'

export function projectSectionForAdmin(
  section: SettingsSection,
  bundle: BlogSettingsBundle,
  masks: SecretMasks,
): unknown {
  const redacted = redactSecretsFromBundle(bundle)
  const projectForAdmin = SECTION_BEHAVIOURS[section]?.projectForAdmin
  const projected =
    projectForAdmin !== undefined ? projectForAdmin(redacted, masks) : redacted[SECTION_REGISTRY[section].key]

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

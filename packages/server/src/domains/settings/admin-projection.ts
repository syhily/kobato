import type { SectionUpdateEnvelope } from '@kobato/api/contracts/admin/settings'
import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { BlogSettingsBundle, SectionAdminOutput } from '@kobato/api/floor/settings/types'

import { SECTION_REGISTRY, typedSectionAdminSchemas } from '@kobato/api/floor/settings/sections/registry'
import { redactSecretsFromBundle } from '@kobato/server/domains/settings/masks'
import { SECTION_BEHAVIOURS } from '@kobato/server/domains/settings/sections/behaviours'
import { descriptorFor, DomainError, zodIssueText } from '@kobato/server/infra/http/errors'

type SectionSlice<Section extends SettingsSection> = NonNullable<
  BlogSettingsBundle[(typeof SECTION_REGISTRY)[Section]['key']]
>

function requireSectionSlice<Section extends SettingsSection>(
  redacted: BlogSettingsBundle,
  section: Section,
): SectionSlice<Section> {
  const key: (typeof SECTION_REGISTRY)[Section]['key'] = SECTION_REGISTRY[section].key
  const value = redacted[key]
  if (value === null) {
    throw new DomainError(
      'INTERNAL_SERVER_ERROR',
      descriptorFor('admin.settings.errors.incompleteSections', { sections: key }),
    )
  }
  return value
}

export function projectSectionForAdmin<Section extends SettingsSection>(
  section: Section,
  bundle: BlogSettingsBundle,
  masks: SecretMasks,
): SectionAdminOutput<Section> {
  const redacted = redactSecretsFromBundle(bundle)
  const slice = requireSectionSlice(redacted, section)
  const projectForAdmin = SECTION_BEHAVIOURS[section]?.projectForAdmin
  const projected = projectForAdmin !== undefined ? projectForAdmin(slice, masks) : slice

  const result = typedSectionAdminSchemas[section].safeParse(projected)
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

export function projectSectionUpdateEnvelope<Section extends SettingsSection>(
  section: Section,
  bundle: BlogSettingsBundle,
  masks: SecretMasks,
  warnings: string[],
): SectionUpdateEnvelope<Section> {
  return { section, value: projectSectionForAdmin(section, bundle, masks), warnings }
}

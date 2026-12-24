import type { SectionUpdateEnvelope } from '@kobato/api/contracts/admin/settings'
import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { BlogSettingsBundle, SectionAdminOutput } from '@kobato/api/floor/settings/types'

import { projectSectionAdminSlice } from '@kobato/api/floor/settings/projection'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { redactSecretsFromBundle } from '@kobato/server/domains/settings/masks'
import { descriptorFor, DomainError, zodIssueText } from '@kobato/server/infra/http/errors'
import z from 'zod'

export function projectSectionForAdmin<Section extends SettingsSection>(
  section: Section,
  bundle: BlogSettingsBundle,
  masks: SecretMasks,
): SectionAdminOutput<Section> {
  const key = SECTION_REGISTRY[section].key
  if (bundle[key] === null || bundle[key] === undefined) {
    throw new DomainError(
      'INTERNAL_SERVER_ERROR',
      descriptorFor('admin.settings.errors.incompleteSections', { sections: key }),
    )
  }
  try {
    return projectSectionAdminSlice(section, redactSecretsFromBundle(bundle), masks)
  } catch (error) {
    if (error instanceof z.ZodError) {
      const first = error.issues[0]
      throw new DomainError(
        'INTERNAL_SERVER_ERROR',
        descriptorFor('admin.settings.errors.projectionInvalid', {
          section,
          path: first !== undefined && first.path.length > 0 ? first.path.join('.') : '<root>',
          message: first === undefined ? '' : zodIssueText(first),
        }),
      )
    }
    throw error
  }
}

export function projectSectionUpdateEnvelope<Section extends SettingsSection>(
  section: Section,
  bundle: BlogSettingsBundle,
  masks: SecretMasks,
  warnings: string[],
): SectionUpdateEnvelope<Section> {
  return { section, value: projectSectionForAdmin(section, bundle, masks), masks, warnings }
}

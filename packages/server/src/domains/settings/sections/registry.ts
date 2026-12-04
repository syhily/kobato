import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SectionMeta } from '@kobato/api/floor/settings/sections/registry'

import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { observabilityWriteSchema } from '@kobato/server/domains/settings/sections/observability'
import { descriptorFor, DomainError, messageDescriptor } from '@kobato/server/infra/http/errors'

export function sectionWriteSchema(section: SettingsSection, meta: SectionMeta) {
  if (section === 'observability') {
    return observabilityWriteSchema
  }
  return meta.writeSchema ?? meta.schema
}

export function validateSectionDefaults(meta: SectionMeta): Record<string, unknown> {
  const check = meta.schema.safeParse(meta.defaults)
  if (!check.success) {
    const first = check.error.issues[0]
    throw new DomainError(
      'INTERNAL_SERVER_ERROR',
      descriptorFor('admin.settings.errors.defaultsInvalid', {
        scope: meta.scope,
        path: first !== undefined && first.path.length > 0 ? first.path.join('.') : '<root>',
        message: first === undefined ? '' : messageDescriptor(first.message).fallbackMessage,
      }),
    )
  }
  return unsafeCast<Record<string, unknown>>(check.data)
}

export function buildDefaultSectionPayloads(): {
  section: SettingsSection
  payload: Record<string, unknown>
}[] {
  const out: { section: SettingsSection; payload: Record<string, unknown> }[] = []
  for (const section of SETTINGS_SECTIONS) {
    const meta = SECTION_REGISTRY[section]
    if (meta.defaults === null) {
      continue
    }
    out.push({ section, payload: validateSectionDefaults(meta) })
  }
  return out
}

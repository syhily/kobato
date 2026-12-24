import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SectionMeta } from '@kobato/api/floor/settings/sections/registry'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { Setting } from '@kobato/db/sqlite/types'
import type { SectionUpdateOptions } from '@kobato/server/domains/settings/sections/behaviours'

import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { updateSettingTransactionally } from '@kobato/db/sqlite/operations/system/setting'
import { SECTION_BEHAVIOURS } from '@kobato/server/domains/settings/sections/behaviours'
import { validateSectionDefaults } from '@kobato/server/domains/settings/sections/registry'
import { refreshBlogSettings } from '@kobato/server/domains/settings/services/hydrate'
import { mergeSectionPatch } from '@kobato/server/domains/settings/services/merge-section-patch'
import { applySectionPatch, encryptSecretsInRow } from '@kobato/server/domains/settings/services/secrets-write'
import { sectionChangeHandler } from '@kobato/server/domains/settings/services/section-changes'
import {
  assertSectionPatchKeys,
  INVALID_SETTINGS_DESCRIPTOR,
} from '@kobato/server/domains/settings/services/section-patch'
import { DomainError, descriptorFor, zodIssuesToWire } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('settings.service')

export interface SectionUpdateResult {
  bundle: BlogSettingsBundle | null
  warnings: ErrorMessageDescriptor[]
}

export async function updateBlogSettingsSection(
  db: Database,
  section: SettingsSection,
  payload: unknown,
  updatedBy: number | null,
  options?: SectionUpdateOptions,
): Promise<SectionUpdateResult> {
  const meta: SectionMeta = SECTION_REGISTRY[section]
  const behaviour = SECTION_BEHAVIOURS[section]
  assertSectionPatchKeys(section, payload)

  if (behaviour?.beforeWrite !== undefined) {
    await behaviour.beforeWrite(db, payload, options ?? {})
  }

  updateSettingTransactionally(db, meta.scope, (storedRow) => {
    const base = resolveMergeBase(meta, storedRow)
    const merged = mergeSectionPatch(base, payload)
    const parsed = (behaviour?.writeSchema ?? meta.writeSchema ?? meta.schema).safeParse(merged)
    if (!parsed.success) {
      throw new DomainError('BAD_REQUEST', INVALID_SETTINGS_DESCRIPTOR, zodIssuesToWire(parsed.error.issues))
    }
    behaviour?.afterValidate?.(parsed.data)

    const validated = unsafeCast<Record<string, unknown>>(parsed.data)
    const nextRow = applySectionPatch(section, validated, storedRow)
    const mergedRow = behaviour?.mergeStored !== undefined ? behaviour.mergeStored(nextRow, storedRow) : nextRow

    const encryptedRow = encryptSecretsInRow(section, mergedRow)
    return { data: encryptedRow, updatedBy }
  })
  const bundle = await refreshBlogSettings(db)

  const warnings: ErrorMessageDescriptor[] = []
  const handler = sectionChangeHandler(section)
  if (handler) {
    try {
      await handler()
    } catch (e: unknown) {
      log.error('Section change handler failed', { section, error: String(e) })
      warnings.push(descriptorFor('admin.settings.warnings.sectionChangeFailed'))
    }
  }

  return { bundle, warnings }
}

function resolveMergeBase(meta: SectionMeta, storedRow: Setting | null): Record<string, unknown> {
  if (storedRow !== null && isRecord(storedRow.data)) {
    const parsed = meta.schema.safeParse(storedRow.data)
    if (parsed.success && isRecord(parsed.data)) {
      return parsed.data
    }
    log.warn('Setting row failed schema validation; merging onto section defaults', { scope: meta.scope })
  }
  if (meta.defaults !== null) {
    return validateSectionDefaults(meta)
  }
  return {}
}

import type { FontSlot } from '@kobato/api/contracts/admin/fonts'
import type { FontsSettings } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { FontRow } from '@kobato/db/sqlite/schema/font'
import type { AppRuntime } from '@kobato/server/infra/runtime'

import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { deleteFontRowById, findFontById, findFontRowsByIds } from '@kobato/db/sqlite/operations/system/font'
import { findSettingByScope } from '@kobato/db/sqlite/operations/system/setting'
import { deleteFontPackage } from '@kobato/server/domains/media/fonts/storage'
import { updateBlogSettingsSection } from '@kobato/server/domains/settings/service'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

async function readCurrentFonts(db: Database): Promise<FontsSettings> {
  const row = findSettingByScope(db, SECTION_REGISTRY.fonts.scope)
  const data = row?.data
  if (data) {
    const parsed = SECTION_REGISTRY.fonts.schema.safeParse(data)
    if (parsed.success) {
      return parsed.data
    }
  }
  return SECTION_REGISTRY.fonts.schema.parse(SECTION_REGISTRY.fonts.defaults)
}

export async function setFontSlot(
  db: Database,
  slot: FontSlot,
  fontIds: readonly string[],
  updatedBy: number | null,
  settings: import('@kobato/api/floor/settings/types').BlogSettingsBundle | null,
): Promise<void> {
  const current = await readCurrentFonts(db)
  const next: FontsSettings = {
    ...current,
    [slot]: [...fontIds],
  }
  await updateBlogSettingsSection(db, 'fonts', next, updatedBy, { currentBundle: settings })
}

export async function deleteFont(db: Database, fontId: string, runtime: AppRuntime): Promise<FontRow> {
  const target = await findFontById(db, fontId)
  if (!target) {
    throw new DomainError('NOT_FOUND', descriptorFor('fonts.error.notFound'))
  }
  const current = await readCurrentFonts(db)
  const using: string[] = []
  if (current.global.includes(fontId)) {
    using.push('global')
  }
  if (current.post.includes(fontId)) {
    using.push('post')
  }
  if (current.code.includes(fontId)) {
    using.push('code')
  }
  if (using.length > 0) {
    throw new DomainError('CONFLICT', descriptorFor('fonts.error.inUse', { slots: using.join(', ') }))
  }
  await gcFonts(db, [fontId], runtime)
  return target
}

async function gcFonts(db: Database, fontIds: readonly string[], runtime: AppRuntime): Promise<void> {
  if (fontIds.length === 0) {
    return
  }
  const rows = await findFontRowsByIds(db, fontIds)
  for (const row of rows.values()) {
    try {
      await deleteFontPackage(row.hash, row.storageDriver, runtime)
    } catch {}
    await deleteFontRowById(db, row.id)
  }
}

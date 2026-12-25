import type { BrandingObjectRef, StorageDriver } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { AppRuntime } from '@kobato/server/infra/runtime'

import { type BrandingSlot } from '@kobato/api/floor/settings/sections/assets'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { findSettingByScope, upsertSetting } from '@kobato/db/sqlite/operations/system/setting'
import { type BinarySlot } from '@kobato/server/assets/defaults'
import { generateFaviconPack } from '@kobato/server/domains/media/branding/generate'
import {
  deleteBrandingObject,
  ensureMatchesSlot,
  putBrandingObject,
} from '@kobato/server/domains/media/branding/storage'
import { refreshBlogSettings } from '@kobato/server/domains/settings/service'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import z from 'zod'

const log = getLogger('branding.management')

const FAVICON_DERIVED_SLOTS = [
  'faviconIco',
  'appleTouchIcon',
  'icon192',
  'icon512',
] as const satisfies readonly BinarySlot[]

export async function uploadBrandingAsset(
  db: Database,
  slot: BrandingSlot,
  buffer: Buffer,
  runtime: AppRuntime,
  faviconPackFn: typeof generateFaviconPack = generateFaviconPack,
): Promise<BrandingObjectRef> {
  ensureMatchesSlot(slot, buffer)
  const { driver } = runtime.storage.activeBackend()
  const uploaded: BrandingSlot[] = []
  try {
    const primaryRef = await putBrandingObject(slot, buffer, runtime)
    uploaded.push(slot)

    if (slot === 'faviconSvg') {
      const pack = await faviconPackFn(buffer.toString('utf8'))
      const refs: Partial<Record<BinarySlot, BrandingObjectRef>> = {}
      for (const derived of FAVICON_DERIVED_SLOTS) {
        refs[derived] = await putBrandingObject(derived, pack[derived], runtime)
        uploaded.push(derived)
      }
      await persistBranding(db, { ...refs, [slot]: primaryRef })
      return primaryRef
    }

    await persistBranding(db, { [slot]: primaryRef })
    return primaryRef
  } catch (error) {
    log.warn('Branding upload failed; rolling back uploaded objects', { slot, driver, uploaded, error: String(error) })
    await Promise.allSettled(uploaded.map((s) => deleteBrandingObject(s, driver, runtime)))
    throw error
  }
}

export async function clearBrandingAsset(db: Database, slot: BrandingSlot, runtime: AppRuntime): Promise<void> {
  const slotsToClear: BrandingSlot[] = slot === 'faviconSvg' ? [slot, ...FAVICON_DERIVED_SLOTS] : [slot]
  const row = await readAssetsRow(db)
  const branding = isRecord(row.branding) ? row.branding : {}
  await Promise.all(
    slotsToClear.map((s) => {
      const ref: unknown = Reflect.get(branding, s)
      const driver: StorageDriver = isRecord(ref) ? storageDriverSchema.parse(ref.driver) : 's3'
      return deleteBrandingObject(s, driver, runtime)
    }),
  )
  await persistBrandingDelete(db, slotsToClear)
}

const storageDriverSchema = z.enum(['s3', 'local']).catch('s3')

async function readAssetsRow(db: Database): Promise<Record<string, unknown>> {
  const existing = findSettingByScope(db, SECTION_REGISTRY.assets.scope)
  if (!existing || !isRecord(existing.data)) {
    throw new DomainError('CONFLICT', descriptorFor('assets.error.settingsNotInstalled'))
  }
  return { ...existing.data }
}

async function persistBranding(db: Database, refs: Partial<Record<BrandingSlot, BrandingObjectRef>>): Promise<void> {
  const row = await readAssetsRow(db)
  const branding = isRecord(row.branding) ? { ...row.branding } : {}
  for (const [slot, ref] of Object.entries(refs)) {
    branding[slot] = ref
  }
  row.branding = branding
  upsertSetting(db, row, null, SECTION_REGISTRY.assets.scope)
  await refreshBlogSettings(db)
}

async function persistBrandingDelete(db: Database, slots: BrandingSlot[]): Promise<void> {
  const row = await readAssetsRow(db)
  const branding = isRecord(row.branding) ? { ...row.branding } : {}
  for (const slot of slots) {
    delete branding[slot]
  }
  row.branding = branding
  upsertSetting(db, row, null, SECTION_REGISTRY.assets.scope)
  await refreshBlogSettings(db)
}

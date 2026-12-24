import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { BRANDING_SLOTS } from '@kobato/api/floor/settings/sections/assets'
import { countLocalStorageObjects } from '@kobato/db/sqlite/operations/system/storage'

export interface MigrationStats {
  images: number
  music: number
  branding: number
  backups: number
}

export async function getLocalStorageMigrationStats(
  db: Database,
  settings: BlogSettingsBundle | null,
): Promise<MigrationStats> {
  const local = await countLocalStorageObjects(db)

  let branding = 0
  const brandingSettings = settings?.assets?.branding
  if (brandingSettings !== undefined) {
    for (const slot of BRANDING_SLOTS) {
      const ref = brandingSettings[slot]
      if (ref !== undefined && typeof ref === 'object' && ref.driver === 'local') {
        branding += 1
      }
    }
  }

  return { images: local.images, music: local.music, branding, backups: local.backups }
}

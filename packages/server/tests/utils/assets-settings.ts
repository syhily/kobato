import type { Database } from '@kobato/db/sqlite/database'

import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { upsertSetting } from '@kobato/db/sqlite/operations/system/setting'

export function seedAssetsRow(db: Database, upload: { maxBytes: number; jpegQuality: number }): void {
  upsertSetting(
    db,
    {
      asset: { host: 'cdn.example.com', scheme: 'https' },
      storage: {
        enabled: true,
        endpoint: 'https://s3.example.com',
        region: 'auto',
        bucket: 'b',
        accessKeyId: 'k',
        secretAccessKey: 's',
        forcePathStyle: false,
        urlTemplate: '',
      },
      upload,
    },
    null,
    SECTION_REGISTRY.assets.scope,
  )
}

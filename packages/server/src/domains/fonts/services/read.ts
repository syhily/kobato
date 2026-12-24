import type { AdminFontDto } from '@kobato/api/contracts/admin/fonts'
import type { Database } from '@kobato/db/sqlite/database'
import type { FontRow } from '@kobato/db/sqlite/types'

import { listFontRows } from '@kobato/db/sqlite/operations/system/font'

export function toAdminFontDto(row: FontRow): AdminFontDto {
  return {
    id: row.id,
    familyName: row.familyName,
    sourceName: row.sourceName,
    hash: row.hash,
    cssKey: row.cssKey,
    storageDriver: row.storageDriver,
    chunkCount: row.chunkCount,
    totalBytes: row.totalBytes,
    etag: row.etag,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function listFonts(db: Database): Promise<AdminFontDto[]> {
  const rows = await listFontRows(db)
  return rows.map(toAdminFontDto)
}

export function resolveSlotOrder(ids: readonly string[], byId: Map<string, FontRow>): FontRow[] {
  const out: FontRow[] = []
  for (const id of ids) {
    const row = byId.get(id)
    if (row) {
      out.push(row)
    }
  }
  return out
}

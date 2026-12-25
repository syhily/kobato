import type { AdminImageDto, AdminImagesListInput, ListImagesOutput } from '@kobato/api/contracts/admin/images'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { ImageRow } from '@kobato/db/sqlite/types'

import { classifyImageKind } from '@kobato/api/floor/assets/images'
import { hasMoreAfterOffset } from '@kobato/api/floor/catalog/listing'
import {
  type AdminImagesListFilters,
  countAdminImages,
  listAdminImageRows,
} from '@kobato/db/sqlite/operations/content/image'
import { safeResolveAssetUrl } from '@kobato/server/infra/storage/public-url'

export async function listImagesForAdmin(
  db: Database,
  input: AdminImagesListInput = {},
  settings: BlogSettingsBundle | null = null,
): Promise<ListImagesOutput> {
  const offset = input.offset ?? 0
  const limit = input.limit ?? 20

  const filters: AdminImagesListFilters = {
    q: input.q,
    kind: input.kind,
    offset,
    limit,
  }

  const [rows, total] = await Promise.all([
    listAdminImageRows(db, filters),
    countAdminImages(db, { q: input.q, kind: input.kind }),
  ])

  return {
    images: rows.map((row) => toAdminImageDto(row, row.uploaderName, settings)),
    total,
    hasMore: hasMoreAfterOffset(offset, rows.length, total),
  }
}

export function toAdminImageDto(
  row: ImageRow,
  uploaderName: string | null,
  settings: BlogSettingsBundle | null = null,
): AdminImageDto {
  return {
    id: String(row.id),
    kind: classifyImageKind(row.storagePath),
    storagePath: row.storagePath,
    publicUrl: resolvePublicUrl(row, settings),
    mimeType: row.mimeType,
    width: row.width,
    height: row.height,
    byteSize: row.byteSize,
    thumbhash: row.thumbhash ?? null,
    uploaderId: row.uploaderId === null ? null : String(row.uploaderId),
    uploaderName,
    note: row.note ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function resolvePublicUrl(row: ImageRow, settings: BlogSettingsBundle | null): string {
  return safeResolveAssetUrl(settings, row.storagePath, row.updatedAt.getTime()) ?? row.storagePath
}

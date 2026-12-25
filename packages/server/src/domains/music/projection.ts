import type { AdminMusicDto } from '@kobato/api/contracts/admin/music'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { MusicRow } from '@kobato/db/sqlite/types'

import { safeResolveAssetUrl } from '@kobato/server/infra/storage/public-url'

export function toAdminMusicDto(
  row: MusicRow & { uploaderName?: string | null },
  settings: BlogSettingsBundle | null,
  uploaderNameOverride?: string | null,
): AdminMusicDto {
  const uploaderName = uploaderNameOverride !== undefined ? uploaderNameOverride : (row.uploaderName ?? null)
  if (row.source !== 'netease' && row.source !== 'tencent') {
    throw new Error(`Unsupported music source: ${row.source}`)
  }
  return {
    id: row.id.toString(),
    source: row.source,
    sourceId: row.sourceId,
    playerId: row.playerId,
    name: row.name,
    artist: splitArtist(row.artist),
    album: row.album,
    audioStoragePath: row.audioStoragePath,
    audioUrl: safeResolveAssetUrl(settings, row.audioStoragePath) ?? row.audioStoragePath,
    coverStoragePath: row.coverStoragePath,
    coverUrl: safeResolveAssetUrl(settings, row.coverStoragePath) ?? row.coverStoragePath,
    lyric: row.lyric,
    uploaderId: row.uploaderId === null ? null : row.uploaderId.toString(),
    uploaderName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function splitArtist(packed: string): string[] {
  return packed
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part !== '')
}

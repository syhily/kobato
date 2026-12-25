import type { AdminMusicDto, ListMusicOutput, MetingSource, SearchMusicOutput } from '@kobato/api/contracts/admin/music'
import type { PublicMusicMeta } from '@kobato/api/contracts/public/music'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { MusicRow } from '@kobato/db/sqlite/types'
import type { MusicProvider } from '@kobato/server/domains/music/providers/types'

import { musicProxyHttpUrl } from '@kobato/api/floor/assets/resource-routes'
import { hasMoreAfterOffset } from '@kobato/api/floor/catalog/listing'
import { brandingVersionSuffix } from '@kobato/api/floor/settings/presentation'
import {
  type AdminMusicListFilters,
  countAdminMusic,
  findAdminMusicRowById,
  findMusicByPlayerId,
  findMusicByPlayerIds,
  listAdminMusicRows,
} from '@kobato/db/sqlite/operations/content/music'
import { toAdminMusicDto } from '@kobato/server/domains/music/projection'
import { getProvider } from '@kobato/server/domains/music/providers/registry'
import { DomainError, codeForStatus, descriptorFor } from '@kobato/server/infra/http/errors'
import { safeFetch } from '@kobato/server/infra/safe-fetch'
import { safeResolveAssetUrl } from '@kobato/server/infra/storage/public-url'

interface ListMusicInput {
  q?: string
  offset?: number
  limit?: number
  sortBy?: 'createdAt' | 'updatedAt' | 'name' | 'artist' | 'album'
  sortOrder?: 'asc' | 'desc'
}

export async function listMusicForAdmin(
  db: Database,
  input: ListMusicInput = {},
  settings: BlogSettingsBundle | null = null,
): Promise<ListMusicOutput> {
  const offset = input.offset ?? 0
  const limit = input.limit ?? 20

  const filters: AdminMusicListFilters = {
    q: input.q,
    offset,
    limit,
    sortBy: input.sortBy,
    sortOrder: input.sortOrder,
  }

  const [rows, total] = await Promise.all([listAdminMusicRows(db, filters), countAdminMusic(db, { q: input.q })])

  return {
    musics: rows.map((row) => toAdminMusicDto(row, settings, row.uploaderName)),
    total,
    hasMore: hasMoreAfterOffset(offset, rows.length, total),
  }
}

export async function findMusicDtoById(
  db: Database,
  id: number,
  settings: BlogSettingsBundle | null = null,
): Promise<AdminMusicDto | null> {
  const row = await findAdminMusicRowById(db, id)
  if (row === null) {
    return null
  }
  return toAdminMusicDto(row, settings, row.uploaderName)
}

export const DEFAULT_MUSIC_COVER_URL = '/images/default-music-cover.png'

function defaultMusicCoverUrl(settings?: BlogSettingsBundle | null): string {
  return `${DEFAULT_MUSIC_COVER_URL}${brandingVersionSuffix(settings?.assets?.branding?.defaultMusicCover)}`
}

function toPublicMusicMeta(
  row: MusicRow,
  settings?: BlogSettingsBundle | null,
  resolveUrl: typeof safeResolveAssetUrl = safeResolveAssetUrl,
): PublicMusicMeta | null {
  const audioUrl = resolveUrl(settings, row.audioStoragePath)
  if (audioUrl === null) {
    return null
  }
  return {
    id: row.playerId,
    name: row.name,
    artist: row.artist,
    album: row.album,
    url: audioUrl,
    pic: resolveUrl(settings, row.coverStoragePath) ?? defaultMusicCoverUrl(settings),
    lyric: row.lyric ?? '',
  }
}

export async function getMusicMetaForPlayer(
  db: Database,
  playerId: string,
  settings?: BlogSettingsBundle | null,
  resolveUrl?: typeof safeResolveAssetUrl,
): Promise<PublicMusicMeta | null> {
  const row = await findMusicByPlayerId(db, playerId)
  return row === null ? null : toPublicMusicMeta(row, settings, resolveUrl)
}

export async function getPublicMusicMetasByIds(
  db: Database,
  playerIds: readonly string[],
  settings?: BlogSettingsBundle | null,
  resolveUrl?: typeof safeResolveAssetUrl,
): Promise<Map<string, PublicMusicMeta>> {
  const rows = await findMusicByPlayerIds(db, playerIds)
  const metas = new Map<string, PublicMusicMeta>()
  for (const row of rows) {
    const meta = toPublicMusicMeta(row, settings, resolveUrl)
    if (meta !== null) {
      metas.set(row.playerId, meta)
    }
  }
  return metas
}

export async function searchMusic(
  source: MetingSource,
  keyword: string,
  limit?: number,
  offset?: number,
  provider: MusicProvider = getProvider(source),
): Promise<SearchMusicOutput> {
  const safeLimit = limit ?? 10
  const { hits, hasMore } = await provider.search(keyword, safeLimit, offset ?? 0)
  return {
    results: hits.map((hit) => ({
      source,
      sourceId: hit.sourceId,
      name: hit.name,
      artist: hit.artist,
      album: hit.album,
      coverUrl: musicProxyHttpUrl('cover', source, hit.sourceId),
      previewUrl: musicProxyHttpUrl('audio', source, hit.sourceId),
    })),
    hasMore,
  }
}

const SOURCE_REFERERS: Record<MetingSource, string> = {
  netease: 'https://music.163.com/',
  tencent: 'https://y.qq.com/',
}

const MAX_PROXY_BYTES = 50 * 1024 * 1024

interface MusicProxyResult {
  body: ReadableStream<Uint8Array>
  contentType: string
  attachment: boolean
}

export async function proxyMusicAsset(
  source: MetingSource,
  sourceId: string,
  kind: 'cover' | 'audio',
): Promise<MusicProxyResult> {
  const provider = getProvider(source)
  const track = await provider.getTrack(sourceId)
  if (track === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('music.error.notFoundOrDeleted'))
  }
  const targetUrl = kind === 'cover' ? await provider.resolveCoverUrl(track) : await provider.resolveAudioUrl(track)
  const result = await safeFetch(targetUrl, {
    stream: true,
    timeoutMs: 30_000,
    maxBytes: MAX_PROXY_BYTES,
    operation: 'music.proxy',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      Referer: SOURCE_REFERERS[source],
    },
  })
  if (!result.ok) {
    const status = result.reason === 'http-error' && result.status !== null ? result.status : 502
    throw new DomainError(codeForStatus(status), descriptorFor('music.error.upstreamUnavailable'))
  }
  if (result.response.body === null) {
    throw new DomainError('BAD_GATEWAY', descriptorFor('music.error.upstreamUnavailable'))
  }
  const upstreamType = result.response.headers.get('content-type') ?? ''
  const playable = upstreamType.startsWith('image/') || upstreamType.startsWith('audio/')
  return {
    body: result.response.body,
    contentType: playable ? upstreamType : 'application/octet-stream',
    attachment: !playable,
  }
}

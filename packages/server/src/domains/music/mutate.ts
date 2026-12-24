import type { AdminMusicDto, MetingSource } from '@kobato/api/contracts/admin/music'
import type { StorageDriver } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { MusicRow, NewMusic } from '@kobato/db/sqlite/types'
import type { ViewerIdentity } from '@kobato/server/domains/auth/rbac'
import type { ProviderTrack } from '@kobato/server/domains/music/providers/types'
import type { SafeFetchFailure } from '@kobato/server/infra/safe-fetch'

import { redactUrlForLog } from '@kobato/api/floor/utils/safe-url'
import {
  findAdminMusicRowById,
  findMusicById,
  findMusicByPlayerId,
  findMusicBySourceAndId,
  insertMusic,
  restoreMusic,
  softDeleteMusic,
  updateMusic,
} from '@kobato/db/sqlite/operations/content/music'
import { toAdminMusicDto } from '@kobato/server/domains/music/projection'
import { getProvider } from '@kobato/server/domains/music/providers/registry'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { processImageBuffer } from '@kobato/server/infra/image/process'
import { getLogger } from '@kobato/server/infra/logger'
import { safeFetch } from '@kobato/server/infra/safe-fetch'
import { activeBackend, backendFor } from '@kobato/server/infra/storage/registry'
import { randomBytes } from 'node:crypto'

const log = getLogger('music.mutate')

const PLAYER_ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
export const PLAYER_ID_RETRY_LIMIT = 5

export const MAX_AUDIO_BYTES = 25 * 1024 * 1024
export const MAX_COVER_BYTES = 5 * 1024 * 1024
export const COVER_SIZE = 300
export const COVER_JPEG_QUALITY = 85

const MUSIC_DOWNLOAD_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36'

function generatePlayerId(): string {
  const bytes = randomBytes(16)
  let id = ''
  for (let i = 0; i < 16; i++) {
    id += PLAYER_ID_ALPHABET[bytes[i] % PLAYER_ID_ALPHABET.length]
  }
  return id
}

export async function generateUniquePlayerId(db: Database): Promise<string> {
  for (let attempt = 0; attempt < PLAYER_ID_RETRY_LIMIT; attempt += 1) {
    const candidate = generatePlayerId()
    const collision = await findMusicByPlayerId(db, candidate)
    if (collision === null) {
      return candidate
    }
    log.warn('playerId collision; retrying', { candidate, attempt })
  }
  throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('music.error.playerIdConflict'))
}

function downloadError(result: SafeFetchFailure, originalUrl: string, what: 'audio' | 'cover'): DomainError {
  switch (result.reason) {
    case 'invalid-url':
      return new DomainError('BAD_REQUEST', descriptorFor('music.error.assetInvalidUrl', { asset: what }))
    case 'bad-protocol':
      return new DomainError('BAD_REQUEST', descriptorFor('music.error.assetBadProtocol', { asset: what }))
    case 'bad-port':
      return new DomainError('BAD_REQUEST', descriptorFor('music.error.assetBadPort', { asset: what }))
    case 'blocked-host':
      return new DomainError('BAD_REQUEST', descriptorFor('music.error.assetBlockedHost', { asset: what }))
    case 'too-many-redirects':
      return new DomainError('BAD_REQUEST', descriptorFor('music.error.assetTooManyRedirects', { asset: what }))
    case 'too-large':
      return new DomainError('BAD_REQUEST', descriptorFor('music.error.assetTooLarge', { asset: what }))
    case 'http-error':
      log.error('Music asset fetch returned non-2xx', {
        url: redactUrlForLog(originalUrl),
        what,
        status: result.status,
      })
      return new DomainError(
        'INTERNAL_SERVER_ERROR',
        descriptorFor('music.error.downloadFailedStatus', { asset: what, status: result.status }),
      )
    case 'dns-failure':
      log.error('Music asset DNS resolution failed', { url: redactUrlForLog(result.url), what, error: result.error })
      return new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('music.error.downloadFailed', { asset: what }))
    case 'timeout':
    case 'fetch-failed':
      log.error('Music asset fetch failed', { url: redactUrlForLog(result.url), what, error: result.error })
      return new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('music.error.downloadFailed', { asset: what }))
    case 'missing-redirect-location':
    case 'redirect-vetoed':
      return new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('music.error.downloadFailed', { asset: what }))
  }
}

export async function downloadBinary(url: string, maxBytes: number, what: 'audio' | 'cover'): Promise<Buffer> {
  const result = await safeFetch(url, {
    timeoutMs: 30_000,
    maxBytes,
    maxRedirects: 5,
    headers: { 'User-Agent': MUSIC_DOWNLOAD_UA },
    operation: 'music.asset',
  })
  if (!result.ok) {
    throw downloadError(result, url, what)
  }
  return Buffer.from(result.body)
}

export interface AddMusicInputs {
  source: MetingSource
  sourceId: string
  uploader: { id: number; name: string } | null
  prefill?: AddMusicPrefill
}

export interface AddMusicPrefill {
  name?: string
  artist?: string[]
  album?: string
  audioUrl?: string
  coverUrl?: string
  lyric?: string | null
}

export interface UpdateMusicMetadataInputs {
  id: number
  name: string
  artist: string[]
  album: string
  lyric: string | null
}

function assertMusicEditableByViewer(row: MusicRow | null, viewer?: ViewerIdentity): asserts row is MusicRow {
  if (row?.deletedAt !== null) {
    throw new DomainError('NOT_FOUND', descriptorFor('music.error.notFound'))
  }
  if (viewer && viewer.role !== 'admin' && row.uploaderId?.toString() !== viewer.id) {
    throw new DomainError('NOT_FOUND')
  }
}

export async function addMusic(db: Database, input: AddMusicInputs): Promise<AdminMusicDto> {
  const existing = await findMusicBySourceAndId(db, input.source, input.sourceId)
  if (existing?.deletedAt === null) {
    return toAdminMusicDto({ ...existing, uploaderName: input.uploader?.name ?? null }, input.uploader?.name ?? null)
  }

  const restoring = existing

  const provider = getProvider(input.source)
  const track = await provider.getTrack(input.sourceId)
  if (track === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('music.error.upstreamTrackNotFound', { sourceId: input.sourceId }))
  }

  const metadata = mergeMetadata(track, input.prefill)

  const playerId = restoring?.playerId ?? (await generateUniquePlayerId(db))
  const audioStoragePath = `musics/${playerId}.mp3`
  const coverStoragePath = `musics/${playerId}.jpg`

  const [audioUrl, coverUrl] = await Promise.all([
    input.prefill?.audioUrl ?? provider.resolveAudioUrl(track),
    input.prefill?.coverUrl ?? provider.resolveCoverUrl(track),
  ])

  const [audioBuffer, coverSrcBuffer, lyricText] = await Promise.all([
    downloadBinary(audioUrl, MAX_AUDIO_BYTES, 'audio'),
    downloadBinary(coverUrl, MAX_COVER_BYTES, 'cover'),
    input.prefill?.lyric === undefined ? provider.getLyric(track) : input.prefill.lyric,
  ])

  const processed = await processImageBuffer(
    {
      buffer: coverSrcBuffer,
      jpegQuality: COVER_JPEG_QUALITY,
      resize: { width: COVER_SIZE, height: COVER_SIZE, fit: 'cover' },
    },
    'music.cover',
  ).catch((error: unknown) => {
    log.error('Cover image processing failed', { sourceId: input.sourceId, error })
    throw error
  })
  const coverProcessed = processed.buffer

  const { backend, driver } = restoring
    ? { backend: backendFor(restoring.storageDriver), driver: restoring.storageDriver }
    : activeBackend()
  await Promise.all([
    backend.put({ key: audioStoragePath, body: audioBuffer, contentType: 'audio/mpeg', visibility: 'public' }),
    backend.put({ key: coverStoragePath, body: coverProcessed, contentType: 'image/jpeg', visibility: 'public' }),
  ])

  const newRow: NewMusic = {
    source: input.source,
    sourceId: input.sourceId,
    playerId,
    name: metadata.name,
    artist: metadata.artist.join(' / '),
    album: metadata.album,
    audioStoragePath,
    coverStoragePath,
    storageDriver: driver,
    lyric: lyricText,
    uploaderId: input.uploader?.id ?? null,
  }

  let row: MusicRow
  try {
    if (restoring) {
      const restored = await restoreMusic(db, restoring.id, {
        name: newRow.name,
        artist: newRow.artist,
        album: newRow.album,
        lyric: newRow.lyric,
        uploaderId: newRow.uploaderId,
      })
      if (restored === null) {
        throw new Error(`restore target vanished: music id=${restoring.id}`)
      }
      row = restored
    } else {
      row = await insertMusic(db, newRow)
    }
  } catch (error) {
    log.error('Music write failed; rolling back uploads', {
      sourceId: input.sourceId,
      playerId,
      driver,
      error,
    })
    await (restoring
      ? deleteRestoredObjectsUnlessClaimed(db, restoring.id, driver, audioStoragePath, coverStoragePath)
      : Promise.allSettled([backendFor(driver).delete(audioStoragePath), backendFor(driver).delete(coverStoragePath)]))
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('music.error.metadataWriteFailed'))
  }

  return toAdminMusicDto(row, input.uploader?.name ?? null)
}

export async function deleteMusic(db: Database, id: number, viewer?: ViewerIdentity): Promise<void> {
  const existing = await findMusicById(db, id)
  assertMusicEditableByViewer(existing, viewer)

  await Promise.allSettled([
    backendFor(existing.storageDriver).delete(existing.audioStoragePath),
    backendFor(existing.storageDriver).delete(existing.coverStoragePath),
  ])

  const deleted = await softDeleteMusic(db, id)
  if (deleted === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('music.error.notFound'))
  }
}

export async function updateMusicMetadata(
  db: Database,
  input: UpdateMusicMetadataInputs,
  viewer?: ViewerIdentity,
): Promise<AdminMusicDto> {
  const existing = await findAdminMusicRowById(db, input.id)
  if (existing?.deletedAt !== null) {
    throw new DomainError('NOT_FOUND', descriptorFor('music.error.notFound'))
  }
  assertMusicEditableByViewer(existing, viewer)

  const updated = await updateMusic(db, input.id, {
    name: input.name,
    artist: input.artist.join(' / '),
    album: input.album,
    lyric: input.lyric,
  })
  if (updated === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('music.error.notFound'))
  }

  return toAdminMusicDto({ ...updated, uploaderName: existing.uploaderName }, existing.uploaderName)
}

async function deleteRestoredObjectsUnlessClaimed(
  db: Database,
  rowId: number,
  driver: StorageDriver,
  audioStoragePath: string,
  coverStoragePath: string,
): Promise<void> {
  const claimant = await findMusicById(db, rowId).catch(() => null)
  if (claimant?.audioStoragePath === audioStoragePath && claimant.coverStoragePath === coverStoragePath) {
    return
  }
  await Promise.allSettled([backendFor(driver).delete(audioStoragePath), backendFor(driver).delete(coverStoragePath)])
}

function mergeMetadata(
  track: ProviderTrack,
  prefill: AddMusicPrefill | undefined,
): { name: string; artist: string[]; album: string } {
  const name = pickNonEmpty(prefill?.name, track.name)
  const album = pickNonEmpty(prefill?.album, track.album)
  const artist = prefill?.artist !== undefined && prefill.artist.length > 0 ? prefill.artist : track.artist
  return { name, artist, album }
}

function pickNonEmpty(...values: (string | undefined)[]): string {
  for (const value of values) {
    if (value !== undefined && value.trim() !== '') {
      return value.trim()
    }
  }
  return ''
}

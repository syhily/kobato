import type { MusicProvider, ProviderTrack } from '@kobato/server/domains/music/providers/types'

import { type AdminMusicDto, type MetingSource } from '@kobato/api/contracts/admin/music'
import { type BlogSettingsBundle, type StorageDriver } from '@kobato/api/floor/settings/types'
import { redactUrlForLog } from '@kobato/api/floor/utils/safe-url'
import { type Database } from '@kobato/db/sqlite/database'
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
import { type MusicRow, type NewMusic } from '@kobato/db/sqlite/types'
import { type Actor } from '@kobato/server/domains/identity/types'
import { toAdminMusicDto } from '@kobato/server/domains/music/projection'
import { getProvider } from '@kobato/server/domains/music/providers/registry'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { processImageBuffer } from '@kobato/server/infra/image/process'
import { getLogger } from '@kobato/server/infra/logger'
import { requireProductionRuntime, type AppRuntime } from '@kobato/server/infra/runtime'
import { type SafeFetchFailure, safeFetch } from '@kobato/server/infra/safe-fetch'
import { randomBytes } from 'node:crypto'
const log = getLogger('music.mutate')

const PLAYER_ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
export const PLAYER_ID_RETRY_LIMIT = 5

export const MAX_AUDIO_BYTES = 25 * 1024 * 1024
export const MAX_COVER_BYTES = 5 * 1024 * 1024
const COVER_SIZE = 300
const COVER_JPEG_QUALITY = 85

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

interface AddMusicInputs {
  source: MetingSource
  sourceId: string
  uploader: { id: number; name: string } | null
  prefill?: AddMusicPrefill
}

interface AddMusicPrefill {
  name?: string
  artist?: string[]
  album?: string
  audioUrl?: string
  coverUrl?: string
  lyric?: string | null
}

interface UpdateMusicMetadataInputs {
  id: number
  name: string
  artist: string[]
  album: string
  lyric: string | null
}

function assertMusicEditableByActor(row: MusicRow | null, actor: Actor): asserts row is MusicRow {
  if (row?.deletedAt !== null) {
    throw new DomainError('NOT_FOUND', descriptorFor('music.error.notFound'))
  }
  if (actor.role !== 'admin' && row.uploaderId !== actor.id) {
    throw new DomainError('NOT_FOUND')
  }
}

export interface AddMusicPorts {
  provider?: MusicProvider
  processCover?: typeof processImageBuffer
  restoreMusic?: typeof restoreMusic
}

export async function addMusic(
  db: Database,
  input: AddMusicInputs,
  settings: BlogSettingsBundle | null = null,
  runtime: AppRuntime = requireProductionRuntime(),
  ports: AddMusicPorts = {},
): Promise<AdminMusicDto> {
  const existing = await findMusicBySourceAndId(db, input.source, input.sourceId)
  if (existing?.deletedAt === null) {
    return toAdminMusicDto(
      { ...existing, uploaderName: input.uploader?.name ?? null },
      settings,
      input.uploader?.name ?? null,
    )
  }

  const restoring = existing

  const provider = ports.provider ?? getProvider(input.source)
  const processCover = ports.processCover ?? processImageBuffer
  const restoreMusicRow = ports.restoreMusic ?? restoreMusic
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

  const processed = await processCover(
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
    ? { backend: runtime.storage.backendFor(restoring.storageDriver), driver: restoring.storageDriver }
    : runtime.storage.activeBackend()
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
      const restored = await restoreMusicRow(db, restoring.id, {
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
      ? deleteRestoredObjectsUnlessClaimed(db, restoring.id, driver, audioStoragePath, coverStoragePath, runtime)
      : Promise.allSettled([
          runtime.storage.backendFor(driver).delete(audioStoragePath),
          runtime.storage.backendFor(driver).delete(coverStoragePath),
        ]))
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('music.error.metadataWriteFailed'))
  }

  return toAdminMusicDto(row, settings, input.uploader?.name ?? null)
}

export async function deleteMusic(db: Database, id: number, actor: Actor, runtime: AppRuntime): Promise<void> {
  const existing = await findMusicById(db, id)
  assertMusicEditableByActor(existing, actor)

  await Promise.allSettled([
    runtime.storage.backendFor(existing.storageDriver).delete(existing.audioStoragePath),
    runtime.storage.backendFor(existing.storageDriver).delete(existing.coverStoragePath),
  ])

  const deleted = await softDeleteMusic(db, id)
  if (deleted === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('music.error.notFound'))
  }
}

export async function updateMusicMetadata(
  db: Database,
  input: UpdateMusicMetadataInputs,
  actor: Actor,
  settings: BlogSettingsBundle | null = null,
): Promise<AdminMusicDto> {
  const existing = await findAdminMusicRowById(db, input.id)
  assertMusicEditableByActor(existing, actor)

  const updated = await updateMusic(db, input.id, {
    name: input.name,
    artist: input.artist.join(' / '),
    album: input.album,
    lyric: input.lyric,
  })
  if (updated === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('music.error.notFound'))
  }

  return toAdminMusicDto({ ...updated, uploaderName: existing.uploaderName }, settings, existing.uploaderName)
}

async function deleteRestoredObjectsUnlessClaimed(
  db: Database,
  rowId: number,
  driver: StorageDriver,
  audioStoragePath: string,
  coverStoragePath: string,
  runtime: AppRuntime,
): Promise<void> {
  const claimant = await findMusicById(db, rowId).catch(() => null)
  if (claimant?.audioStoragePath === audioStoragePath && claimant.coverStoragePath === coverStoragePath) {
    return
  }
  await Promise.allSettled([
    runtime.storage.backendFor(driver).delete(audioStoragePath),
    runtime.storage.backendFor(driver).delete(coverStoragePath),
  ])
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

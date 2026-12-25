import type { AdminFriendDto, AdminFriendsListOutput } from '@kobato/api/contracts/admin/friends'
import type { Friend } from '@kobato/api/floor/catalog/model'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { FriendRow } from '@kobato/db/sqlite/types'
import type { EmailEnv } from '@kobato/server/infra/email/env'
import type { AppRuntime } from '@kobato/server/infra/runtime'

import { isOnSiteOrigin } from '@kobato/api/floor/assets/asset-url'
import {
  extractFriendHostSafe,
  friendPosterStoragePath,
  friendPosterStoragePathFromUrl,
} from '@kobato/api/floor/assets/images'
import { hasMoreAfterOffset } from '@kobato/api/floor/catalog/listing'
import { findImagesByStoragePaths, updateImageStoragePath } from '@kobato/db/sqlite/operations/content/image'
import {
  type AdminFriendsListFilters,
  countAdminFriends,
  findFriendByHomepage,
  findFriendById,
  insertFriend,
  listAdminFriendRows,
  listPublicFriendRows,
  updateFriend,
} from '@kobato/db/sqlite/operations/engagement/friend'
import { sendNewFriendApplication } from '@kobato/server/domains/friends/email'
import { hydrateImageRefs } from '@kobato/server/domains/media/query'
import { fireAndForgetNotify } from '@kobato/server/infra/email/admin-notification'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { siteWebsiteUrl } from '@kobato/server/infra/storage/public-url'

const log = getLogger('friends.service')

export type PublicFriend = Omit<Friend, 'posterThumbhash'>

function baseFriendFields(row: FriendRow): Omit<PublicFriend, 'description'> {
  return {
    website: row.website,
    homepage: row.homepage,
    poster: row.poster,
  }
}

export function toPublicFriend(row: FriendRow): PublicFriend {
  return {
    ...baseFriendFields(row),
    description: row.description ?? undefined,
  }
}

export function toAdminFriendDto(row: FriendRow): AdminFriendDto {
  return {
    ...baseFriendFields(row),
    id: String(row.id),
    description: row.description,
    rssUrl: row.rssUrl,
    visible: row.visible,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function listPublicFriends(db: Database): Promise<PublicFriend[]> {
  const rows = await listPublicFriendRows(db)
  return rows.map(toPublicFriend)
}

export async function listFriendsForAdmin(
  db: Database,
  filters: AdminFriendsListFilters,
): Promise<AdminFriendsListOutput> {
  const offset = filters.offset ?? 0
  const [rows, total] = await Promise.all([
    listAdminFriendRows(db, filters),
    countAdminFriends(db, { q: filters.q, includeHidden: filters.includeHidden, visible: filters.visible }),
  ])
  return {
    friends: rows.map(toAdminFriendDto),
    total,
    hasMore: hasMoreAfterOffset(offset, rows.length, total),
  }
}

interface UpsertFriendInputs {
  id?: number
  website: string
  description?: string | null
  homepage: string
  poster: string
  rssUrl?: string | null
  visible: boolean
}

async function assertHomepageAvailable(db: Database, homepage: string, excludeId?: number): Promise<void> {
  const dup = await findFriendByHomepage(db, homepage)
  if (dup !== null && dup.id !== excludeId) {
    throw new DomainError('CONFLICT', descriptorFor('friends.error.duplicateHomepage'), [
      { ...descriptorFor('friends.error.homepageTaken'), path: ['homepage'] },
    ])
  }
}

export async function upsertAdminFriend(
  db: Database,
  input: UpsertFriendInputs,
  settings: BlogSettingsBundle | null,
  runtime: AppRuntime,
): Promise<AdminFriendDto> {
  const description = normaliseNullable(input.description)
  const rssUrl = normaliseNullable(input.rssUrl)
  const poster = assertUploadedPoster(input.homepage, input.poster, settings)

  if (input.id === undefined) {
    await assertHomepageAvailable(db, input.homepage)
    const row = await insertFriend(db, {
      website: input.website,
      description,
      homepage: input.homepage,
      poster,
      rssUrl,
      visible: input.visible,
    })
    return toAdminFriendDto(row)
  }

  const existing = await findFriendById(db, input.id)
  if (existing === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('friends.error.notFound'))
  }
  if (existing.homepage !== input.homepage) {
    await assertHomepageAvailable(db, input.homepage, input.id)
  }
  const nextPoster = await relocatePosterForHomepage(
    db,
    existing.homepage,
    existing.poster,
    input.homepage,
    poster,
    runtime,
  )
  const updated = await updateFriend(db, input.id, {
    website: input.website,
    description,
    homepage: input.homepage,
    poster: nextPoster,
    rssUrl,
    visible: input.visible,
  })
  if (updated === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('friends.error.notFound'))
  }
  return toAdminFriendDto(updated)
}

function invalidPosterError(): DomainError {
  return new DomainError('BAD_REQUEST', descriptorFor('friends.error.posterUploadRequired'), [
    { ...descriptorFor('friends.error.posterUploadRequired'), path: ['poster'] },
  ])
}

function assertUploadedPoster(homepage: string, poster: string, settings: BlogSettingsBundle | null): string {
  const trimmed = poster.trim()
  const expected = friendPosterStoragePath(homepage)
  if (expected === null || friendPosterStoragePathFromUrl(trimmed) !== expected) {
    throw invalidPosterError()
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    if (!isOnSiteOrigin(new URL(trimmed), siteWebsiteUrl(settings))) {
      throw invalidPosterError()
    }
  }
  return trimmed
}

async function relocatePosterForHomepage(
  db: Database,
  previousHomepage: string,
  previousPoster: string,
  homepage: string,
  poster: string,
  runtime: AppRuntime,
): Promise<string> {
  if (extractFriendHostSafe(previousHomepage) === extractFriendHostSafe(homepage)) {
    return poster
  }
  const previousPath = friendPosterStoragePath(previousHomepage)
  const targetPath = friendPosterStoragePath(homepage)
  if (previousPath === null || targetPath === null || friendPosterStoragePathFromUrl(previousPoster) !== previousPath) {
    return poster
  }
  const rows = await findImagesByStoragePaths(db, [previousPath, targetPath])
  if (rows.some((row) => row.storagePath === targetPath)) {
    return poster
  }
  const source = rows.find((row) => row.storagePath === previousPath)
  if (source === undefined) {
    throw new DomainError('NOT_FOUND', descriptorFor('images.error.objectMissing'))
  }
  const backend = runtime.storage.backendFor(source.storageDriver)
  try {
    const body = await backend.get(previousPath)
    await backend.put({ key: targetPath, body, contentType: source.mimeType, visibility: 'public' })
  } catch (error) {
    log.error('Failed to copy friend poster to the new homepage host', { previousPath, targetPath, error })
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('friends.error.posterMoveFailed'))
  }
  try {
    const moved = await updateImageStoragePath(db, source.id, targetPath)
    if (moved === null) {
      throw new Error('Image metadata disappeared during friend poster move')
    }
  } catch (error) {
    await backend.delete(targetPath).catch(() => undefined)
    log.error('Failed to update friend poster metadata after storage move', { previousPath, targetPath, error })
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('friends.error.posterMoveFailed'))
  }
  await backend.delete(previousPath).catch((error) => {
    log.warn('Failed to remove the previous friend poster object after moving it', { previousPath, error })
  })
  return poster
}

interface ApplyFriendInputs {
  website: string
  homepage: string
  description?: string
  poster?: string
  rssUrl?: string
}

export async function applyFriend(db: Database, input: ApplyFriendInputs, env: EmailEnv): Promise<void> {
  const dup = await findFriendByHomepage(db, input.homepage)
  if (dup !== null) {
    throw new DomainError('CONFLICT', descriptorFor('friends.error.alreadyApplied'), [
      { ...descriptorFor('friends.error.homepageSubmitted'), path: ['homepage'] },
    ])
  }
  const row = await insertFriend(db, {
    website: input.website,
    description: normaliseNullable(input.description),
    homepage: input.homepage,
    poster: input.poster ?? '',
    rssUrl: normaliseNullable(input.rssUrl),
    visible: false,
  })
  fireAndForgetNotify(sendNewFriendApplication(row, env), log, 'friend application')
}

function normaliseNullable(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null
  }
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

async function hydrateFriendImages(db: Database, friends: Friend[]): Promise<void> {
  await hydrateImageRefs(
    db,
    friends,
    (f) => f.poster,
    (f, lookup) => {
      f.posterThumbhash = lookup?.thumbhash
      if (lookup?.publicUrl != null) {
        f.poster = lookup.publicUrl
      }
    },
  )
}

export async function listAllFriends(db: Database): Promise<Friend[]> {
  const rows = await listPublicFriends(db)
  const friends = rows.map((row) => ({
    website: row.website,
    description: row.description,
    homepage: row.homepage,
    poster: row.poster,
  }))
  await hydrateFriendImages(db, friends)
  return friends
}

import type { AdminImageDto } from '@kobato/api/contracts/admin/images'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { AppRuntime } from '@kobato/server/infra/runtime'

import {
  findAdminImageRowById,
  softDeleteImage,
  updateImageNoteWithUploader,
  updateImageThumbhashWithUploader,
} from '@kobato/db/sqlite/operations/content/image'
import { canEditImage, type Actor } from '@kobato/server/domains/identity/types'
import { toAdminImageDto } from '@kobato/server/domains/media/images/admin-read'
import { descriptorFor, DomainError } from '@kobato/server/infra/http/errors'
import { processImageBuffer } from '@kobato/server/infra/image/process'
import { getLogger } from '@kobato/server/infra/logger'
import { StorageObjectNotFound } from '@kobato/server/infra/storage/backend'

const log = getLogger('images.service')

async function requireEditableAdminImage(db: Database, id: number, actor: Actor) {
  const existing = await findAdminImageRowById(db, id)
  if (existing === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('images.error.notFound'))
  }
  if (!canEditImage(actor, existing)) {
    throw new DomainError('NOT_FOUND')
  }
  return existing
}

export async function deleteImage(db: Database, id: number, actor: Actor, runtime: AppRuntime): Promise<void> {
  const existing = await requireEditableAdminImage(db, id, actor)

  try {
    await runtime.storage.backendFor(existing.storageDriver).delete(existing.storagePath)
  } catch (error) {
    log.warn('Storage delete failed; proceeding with DB soft-delete anyway', {
      id: String(id),
      storagePath: existing.storagePath,
      driver: existing.storageDriver,
      error,
    })
  }

  const deleted = await softDeleteImage(db, id)
  if (deleted === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('images.error.notFound'))
  }
}

export async function updateImageNote(
  db: Database,
  id: number,
  note: string | null,
  actor: Actor,
  settings: BlogSettingsBundle | null = null,
): Promise<AdminImageDto> {
  await requireEditableAdminImage(db, id, actor)
  const updated = await updateImageNoteWithUploader(db, id, note)
  if (updated === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('images.error.notFound'))
  }
  return toAdminImageDto(updated, updated.uploaderName, settings)
}

export async function recalculateImageThumbhash(
  db: Database,
  id: number,
  actor: Actor,
  settings: BlogSettingsBundle | null = null,
  runtime: AppRuntime,
): Promise<AdminImageDto> {
  const existing = await requireEditableAdminImage(db, id, actor)

  let buffer: Buffer
  try {
    buffer = await runtime.storage.backendFor(existing.storageDriver).get(existing.storagePath)
  } catch (error) {
    if (error instanceof StorageObjectNotFound) {
      throw new DomainError('NOT_FOUND', descriptorFor('images.error.objectMissing'))
    }
    const errorDetail =
      error instanceof Error ? { errorName: error.name, errorMessage: error.message } : { errorRaw: String(error) }
    log.error('Failed to fetch image from storage for thumbhash recalculation', {
      id: String(id),
      storagePath: existing.storagePath,
      driver: existing.storageDriver,
      ...errorDetail,
    })
    throw new DomainError('INTERNAL_SERVER_ERROR', descriptorFor('images.error.storageFetchFailed'))
  }

  const processed = await processImageBuffer(
    {
      buffer,
      jpegQuality: 82,
    },
    'images.mutate',
  )

  const updated = await updateImageThumbhashWithUploader(db, id, processed.thumbhash)
  if (updated === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('images.error.notFound'))
  }

  return toAdminImageDto(updated, updated.uploaderName, settings)
}

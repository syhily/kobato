import type { UploadImageMetadata, UploadKind } from '@kobato/api/contracts/admin/images'

import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { idFromString } from '@kobato/api/floor/utils/id'
import { adminImagesContract } from '@kobato/api/rpc/admin/images'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { actorOf } from '@kobato/server/domains/identity/types'
import {
  deleteImage,
  recalculateImageThumbhash,
  updateImageNote,
} from '@kobato/server/domains/media/images/admin-mutate'
import { listImagesForAdmin } from '@kobato/server/domains/media/images/admin-read'
import { checkImageUpload, uploadImage } from '@kobato/server/domains/media/images/upload'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { claimStagedUpload } from '@kobato/server/http/staged-upload-claim'
import { DomainError } from '@kobato/server/infra/http/errors'
import { readFile } from 'node:fs/promises'

const impl = implementForAccess(adminImagesContract, 'author')

function uploadKindOf(metadata: UploadImageMetadata): UploadKind {
  switch (metadata.kind) {
    case 'category':
      return { kind: 'category', slug: metadata.slug }
    case 'friend':
      return { kind: 'friend', host: metadata.host }
    case 'generic':
      return { kind: 'generic' }
  }
}

const list = impl.list.handler(({ input, context }) =>
  listImagesForAdmin(
    context.db,
    {
      q: input.q,
      kind: input.kind,
      offset: input.offset,
      limit: input.limit,
    },
    context.settings,
  ),
)

const remove = impl.delete.handler(async ({ input, context }) => {
  await deleteImage(context.db, idFromString(input.id), actorOf(context.viewer), context.runtime)
})

const updateNote = impl.updateNote.handler(async ({ input, context }) => {
  const image = await updateImageNote(
    context.db,
    idFromString(input.id),
    input.note ?? null,
    actorOf(context.viewer),
    context.settings,
  )
  return { image }
})

export interface AdminImagesPorts {
  uploadImage?: typeof uploadImage
  recalculateImageThumbhash?: typeof recalculateImageThumbhash
}

export function createAdminImagesRouter(ports: AdminImagesPorts = {}) {
  const uploadImageFn = ports.uploadImage ?? uploadImage
  const recalculateThumbhash = impl.recalculateThumbhash.handler(async ({ input, context }) => {
    const image = await (ports.recalculateImageThumbhash ?? recalculateImageThumbhash)(
      context.db,
      idFromString(input.id),
      actorOf(context.viewer),
      context.settings,
      context.runtime,
    )
    return { image }
  })

  const upload = impl.upload.handler(async ({ input, context, signal }) => {
    const settings = requireBlogSettingsSection('assets', context.settings)
    return claimStagedUpload(
      context,
      { id: input.uploadId, scope: 'admin', kind: 'image', ownerKey: context.viewer.id, signal },
      async (claimed) => {
        const rejection = checkImageUpload(
          { type: claimed.contentType, size: claimed.length },
          settings.upload.maxBytes,
          context.localization.locale,
        )
        if (rejection !== null) {
          throw new DomainError(rejection.code, rejection.descriptor)
        }
        const uploader = { id: idFromString(context.viewer.id), name: context.viewer.name }
        const buffer = await readFile(claimed.path)
        const { metadata } = claimed.payload
        const image = await uploadImageFn(
          context.db,
          {
            kind: uploadKindOf(metadata),
            buffer,
            note: metadata.note ?? null,
            uploader,
            maxBytes: settings.upload.maxBytes,
            jpegQuality: settings.upload.jpegQuality,
            locale: context.localization.locale,
          },
          context.settings,
          context.runtime,
        )
        recordAuditEventFromContext(context, {
          action: 'image_uploaded',
          resourceType: 'image',
          resourceId: image.id,
        })
        return { image }
      },
    )
  })

  return impl.router({
    list,
    delete: remove,
    updateNote,
    recalculateThumbhash,
    upload,
  })
}

export const adminImagesRouter = createAdminImagesRouter()

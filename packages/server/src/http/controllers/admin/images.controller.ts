import type { UploadImageMetadata, UploadKind } from '@kobato/api/contracts/admin/images'

import { idFromString } from '@kobato/api/floor/utils/id'
import { adminImagesContract } from '@kobato/api/rpc/admin/images'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { toActor } from '@kobato/server/domains/identity/service'
import {
  deleteImage,
  recalculateImageThumbhash,
  updateImageNote,
} from '@kobato/server/domains/media/images/admin-mutate'
import { listImagesForAdmin } from '@kobato/server/domains/media/images/admin-read'
import { checkImageUpload, uploadImage } from '@kobato/server/domains/media/images/upload'
import { implementForAccess, localizedOrpcErrorDescriptor } from '@kobato/server/http/orpc-base'
import { claimStagedUpload } from '@kobato/server/http/staged-upload-claim'
import { requireSettingsSection } from '@kobato/server/infra/settings-holder'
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
  listImagesForAdmin(context.db, {
    q: input.q,
    kind: input.kind,
    offset: input.offset,
    limit: input.limit,
  }),
)

const remove = impl.delete.handler(async ({ input, context }) => {
  await deleteImage(context.db, idFromString(input.id), toActor(context.viewer))
  recordAuditEventFromContext(context, {
    action: 'image_deleted',
    resourceType: 'image',
    resourceId: input.id,
  })
})

const updateNote = impl.updateNote.handler(async ({ input, context }) => {
  const image = await updateImageNote(context.db, idFromString(input.id), input.note ?? null, toActor(context.viewer))
  recordAuditEventFromContext(context, {
    action: 'image_note_updated',
    resourceType: 'image',
    resourceId: input.id,
  })
  return { image }
})

const recalculateThumbhash = impl.recalculateThumbhash.handler(async ({ input, context }) => {
  const image = await recalculateImageThumbhash(context.db, idFromString(input.id), toActor(context.viewer))
  return { image }
})

const upload = impl.upload.handler(async ({ input, context, signal }) => {
  const settings = requireSettingsSection('assets')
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
        throw localizedOrpcErrorDescriptor(context, rejection.code, rejection.descriptor)
      }
      const uploader = { id: idFromString(context.viewer.id), name: context.viewer.name }
      const buffer = await readFile(claimed.path)
      const { metadata } = claimed.payload
      const image = await uploadImage(context.db, {
        kind: uploadKindOf(metadata),
        buffer,
        note: metadata.note ?? null,
        uploader,
        maxBytes: settings.upload.maxBytes,
        jpegQuality: settings.upload.jpegQuality,
        locale: context.localization.locale,
      })
      recordAuditEventFromContext(context, {
        action: 'image_uploaded',
        resourceType: 'image',
        resourceId: image.id,
      })
      return { image }
    },
  )
})

export const adminImagesRouter = impl.router({
  list,
  delete: remove,
  updateNote,
  recalculateThumbhash,
  upload,
})

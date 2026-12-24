import { idFromString } from '@kobato/api/floor/utils/id'
import { adminImagesContract } from '@kobato/api/rpc/admin/images'
import { readFile } from 'node:fs/promises'

import { recordAuditEventFromContext } from '../../../domains/audit/services/record'
import { userSession } from '../../../domains/auth/primitives'
import { deleteImage, recalculateImageThumbhash, updateImageNote } from '../../../domains/images/services/admin-mutate'
import { listImagesForAdmin } from '../../../domains/images/services/admin-read'
import { checkImageUpload, uploadImage } from '../../../domains/images/services/upload'
import { requireSettingsSection } from '../../../floor/settings/snapshot'
import { implementAuthor, localizedOrpcError, localizedOrpcErrorDescriptor } from '../../orpc-base'
import { claimStagedUpload } from '../../staged-upload-claim'

const impl = implementAuthor(adminImagesContract)

const list = impl.list.handler(({ input, context }) =>
  listImagesForAdmin(context.db, {
    q: input.q,
    kind: input.kind,
    offset: input.offset,
    limit: input.limit,
  }),
)

const remove = impl.delete.handler(async ({ input, context }) => {
  await deleteImage(context.db, idFromString(input.id), context.viewer)
  recordAuditEventFromContext(context, {
    action: 'image_deleted',
    resourceType: 'image',
    resourceId: input.id,
  })
})

const updateNote = impl.updateNote.handler(async ({ input, context }) => {
  const image = await updateImageNote(context.db, idFromString(input.id), input.note ?? null, context.viewer)
  recordAuditEventFromContext(context, {
    action: 'image_note_updated',
    resourceType: 'image',
    resourceId: input.id,
  })
  return { image }
})

const recalculateThumbhash = impl.recalculateThumbhash.handler(async ({ input, context }) => {
  const image = await recalculateImageThumbhash(context.db, idFromString(input.id), context.viewer)
  return { image }
})

const upload = impl.upload.handler(async ({ input, context, signal }) => {
  const settings = requireSettingsSection('assets')
  return claimStagedUpload(
    context,
    { id: input.uploadId, scope: 'admin', kind: 'image', ownerKey: context.viewer.id, signal },
    async (claimed) => {
      const rejection = checkImageUpload({ type: claimed.contentType, size: claimed.length }, settings.upload.maxBytes)
      if (rejection !== null) {
        throw localizedOrpcErrorDescriptor(context, rejection.code, rejection.descriptor)
      }
      const sessionUser = userSession(context.session)
      if (!sessionUser) {
        throw localizedOrpcError(context, 'UNAUTHORIZED', 'error.api.unauthorized')
      }
      const uploader = { id: idFromString(sessionUser.id), name: sessionUser.name }
      const buffer = await readFile(claimed.path)
      const { metadata } = claimed.payload
      const baseArgs = {
        buffer,
        note: metadata.note ?? null,
        uploader,
        maxBytes: settings.upload.maxBytes,
        jpegQuality: settings.upload.jpegQuality,
      }
      let image
      if (metadata.kind === 'generic') {
        image = await uploadImage(context.db, { kind: { kind: 'generic' }, ...baseArgs })
      } else if (metadata.kind === 'category') {
        image = await uploadImage(context.db, { kind: { kind: 'category', slug: metadata.slug }, ...baseArgs })
      } else {
        image = await uploadImage(context.db, { kind: { kind: 'friend', host: metadata.host }, ...baseArgs })
      }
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

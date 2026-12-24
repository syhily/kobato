import {
  adminImageIdInput,
  adminImageMutationOutputDto,
  adminImageNoteInput,
  adminImageUploadInput,
  adminImagesListInput,
  listImagesOutputDto,
} from '@kobato/api/contracts/admin/images'
import { voidOutput } from '@kobato/api/contracts/primitives'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminImagesContract = {
  list: defineQuery({ access: 'author' }).input(adminImagesListInput).output(listImagesOutputDto),
  delete: defineMutation({ access: 'author' })
    .input(adminImageIdInput)
    .output(voidOutput)
    .meta(
      auditMeta(adminImageIdInput, voidOutput, {
        resourceType: 'image',
        action: 'image_deleted',
        resourceId: (input) => input.id,
      }),
    ),
  updateNote: defineMutation({ access: 'author' })
    .input(adminImageNoteInput)
    .output(adminImageMutationOutputDto)
    .meta(
      auditMeta(adminImageNoteInput, adminImageMutationOutputDto, {
        resourceType: 'image',
        action: 'image_note_updated',
        resourceId: (input) => input.id,
      }),
    ),
  recalculateThumbhash: defineMutation({ access: 'author' })
    .input(adminImageIdInput)
    .output(adminImageMutationOutputDto),
  upload: defineMutation({
    access: 'author',
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(adminImageUploadInput)
    .output(adminImageMutationOutputDto),
}

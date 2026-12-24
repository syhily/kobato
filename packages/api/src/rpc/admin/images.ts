import {
  adminImageIdInput,
  adminImageMutationOutputDto,
  adminImageNoteInput,
  adminImageUploadInput,
  adminImagesListInput,
  listImagesOutputDto,
} from '@kobato/api/contracts/admin/images'
import { voidOutput } from '@kobato/api/contracts/primitives'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminImagesContract = {
  list: defineQuery({ access: 'author' }).input(adminImagesListInput).output(listImagesOutputDto),
  delete: defineMutation({ access: 'author' }).input(adminImageIdInput).output(voidOutput),
  updateNote: defineMutation({ access: 'author' }).input(adminImageNoteInput).output(adminImageMutationOutputDto),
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

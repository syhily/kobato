import {
  adminImageIdInput,
  adminImageMutationOutputDto,
  adminImageNoteInput,
  adminImageUploadInput,
  adminImagesListInput,
  listImagesOutputDto,
} from '../../contracts/admin/images'
import { voidOutput } from '../../contracts/primitives'
import { defineMutation, defineQuery } from '../define-procedure'

export const adminImagesContract = {
  list: defineQuery().input(adminImagesListInput).output(listImagesOutputDto),
  delete: defineMutation().input(adminImageIdInput).output(voidOutput),
  updateNote: defineMutation().input(adminImageNoteInput).output(adminImageMutationOutputDto),
  recalculateThumbhash: defineMutation().input(adminImageIdInput).output(adminImageMutationOutputDto),
  upload: defineMutation({ requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' } })
    .input(adminImageUploadInput)
    .output(adminImageMutationOutputDto),
}

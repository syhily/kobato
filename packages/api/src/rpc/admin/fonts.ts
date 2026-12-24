import {
  adminCanvasFontUploadInput,
  adminCanvasFontUploadOutputDto,
  adminFontDeleteInput,
  adminFontDeleteOutputDto,
  adminFontsListInput,
  adminFontSetSlotOutputDto,
  adminFontUploadInput,
  adminFontUploadOutputDto,
  listFontsOutputDto,
  setFontSlotInputDto,
} from '@kobato/api/contracts/admin/fonts'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminFontsContract = {
  list: defineQuery({ access: 'admin' }).input(adminFontsListInput).output(listFontsOutputDto),
  delete: defineMutation({ access: 'admin' }).input(adminFontDeleteInput).output(adminFontDeleteOutputDto),
  setSlot: defineMutation({ access: 'admin' }).input(setFontSlotInputDto).output(adminFontSetSlotOutputDto),
  upload: defineMutation({
    access: 'admin',
    requestTimeoutMs: 30 * 60_000,
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(adminFontUploadInput)
    .output(adminFontUploadOutputDto),
  uploadCanvas: defineMutation({
    access: 'admin',
    requestTimeoutMs: 30 * 60_000,
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(adminCanvasFontUploadInput)
    .output(adminCanvasFontUploadOutputDto),
}

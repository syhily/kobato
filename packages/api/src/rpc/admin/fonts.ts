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
} from '../../contracts/admin/fonts'
import { defineMutation, defineQuery } from '../define-procedure'

export const adminFontsContract = {
  list: defineQuery().input(adminFontsListInput).output(listFontsOutputDto),
  delete: defineMutation().input(adminFontDeleteInput).output(adminFontDeleteOutputDto),
  setSlot: defineMutation().input(setFontSlotInputDto).output(adminFontSetSlotOutputDto),
  upload: defineMutation({
    requestTimeoutMs: 30 * 60_000,
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(adminFontUploadInput)
    .output(adminFontUploadOutputDto),
  uploadCanvas: defineMutation({
    requestTimeoutMs: 30 * 60_000,
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(adminCanvasFontUploadInput)
    .output(adminCanvasFontUploadOutputDto),
}

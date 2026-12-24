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
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminFontsContract = {
  list: defineQuery({ access: 'admin' }).input(adminFontsListInput).output(listFontsOutputDto),
  delete: defineMutation({ access: 'admin' })
    .input(adminFontDeleteInput)
    .output(adminFontDeleteOutputDto)
    .meta(
      auditMeta(adminFontDeleteInput, adminFontDeleteOutputDto, {
        resourceType: 'font',
        action: 'font_deleted',
        resourceId: (_input, output) => output.font.id,
        details: (_input, output) => ({ familyName: output.font.familyName, hash: output.font.hash }),
      }),
    ),
  setSlot: defineMutation({ access: 'admin' })
    .input(setFontSlotInputDto)
    .output(adminFontSetSlotOutputDto)
    .meta(
      auditMeta(setFontSlotInputDto, adminFontSetSlotOutputDto, {
        resourceType: 'font',
        action: 'font_slot_updated',
        resourceId: (input) => input.slot,
        details: (input) => ({ fontIds: input.fontIds }),
      }),
    ),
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

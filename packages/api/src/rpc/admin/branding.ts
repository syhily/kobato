import {
  adminBrandingClearInput,
  adminBrandingClearOutputDto,
  adminBrandingUploadInput,
  adminBrandingUploadOutputDto,
} from '@kobato/api/contracts/admin/branding'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export const adminBrandingContract = {
  clear: defineMutation().input(adminBrandingClearInput).output(adminBrandingClearOutputDto),
  upload: defineMutation({
    requestTimeoutMs: 30 * 60_000,
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(adminBrandingUploadInput)
    .output(adminBrandingUploadOutputDto),
}

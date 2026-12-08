import {
  adminBrandingClearInput,
  adminBrandingClearOutputDto,
  adminBrandingUploadInput,
  adminBrandingUploadOutputDto,
} from '@kobato/api/contracts/admin/branding'
import { defineProcedure } from '@kobato/api/rpc/define-procedure'

export const adminBrandingContract = {
  clear: defineProcedure({ method: 'POST', path: '/admin/branding/clear' })
    .input(adminBrandingClearInput)
    .output(adminBrandingClearOutputDto),
  upload: defineProcedure(
    { method: 'POST', path: '/admin/branding/upload' },
    {
      requestTimeoutMs: 30 * 60_000,
      requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
    },
  )
    .input(adminBrandingUploadInput)
    .output(adminBrandingUploadOutputDto),
}

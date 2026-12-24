import {
  adminBrandingClearInput,
  adminBrandingClearOutputDto,
  adminBrandingUploadInput,
  adminBrandingUploadOutputDto,
} from '@kobato/api/contracts/admin/branding'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export const adminBrandingContract = {
  clear: defineMutation({ access: 'admin' })
    .input(adminBrandingClearInput)
    .output(adminBrandingClearOutputDto)
    .meta(
      auditMeta(adminBrandingClearInput, adminBrandingClearOutputDto, {
        resourceType: 'branding',
        action: 'branding_cleared',
        resourceId: (input) => input.slot,
      }),
    ),
  upload: defineMutation({
    access: 'admin',
    requestTimeoutMs: 30 * 60_000,
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(adminBrandingUploadInput)
    .output(adminBrandingUploadOutputDto),
}

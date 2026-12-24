import { adminUploadCreateInput } from '@kobato/api/contracts/admin/uploads'
import {
  TUS_APPEND_TIMEOUT_MS,
  uploadAppendInputSchema,
  uploadAppendOutputSchema,
  uploadStatusInputSchema,
  uploadStatusOutputSchema,
  uploadTerminateInputSchema,
  uploadTicketOutputSchema,
  voidOutput,
} from '@kobato/api/contracts/primitives'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export const adminUploadsContract = {
  create: defineMutation({
    access: 'authenticated',
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(adminUploadCreateInput)
    .output(uploadTicketOutputSchema),
  append: defineMutation({ access: 'authenticated', requestTimeoutMs: TUS_APPEND_TIMEOUT_MS })
    .input(uploadAppendInputSchema)
    .output(uploadAppendOutputSchema),
  status: defineMutation({ access: 'authenticated' }).input(uploadStatusInputSchema).output(uploadStatusOutputSchema),
  terminate: defineMutation({ access: 'authenticated' }).input(uploadTerminateInputSchema).output(voidOutput),
}

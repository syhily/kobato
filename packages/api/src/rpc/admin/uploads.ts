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
import { defineProcedure } from '@kobato/api/rpc/define-procedure'

export const adminUploadsContract = {
  create: defineProcedure(
    { method: 'POST', path: '/admin/uploads/create' },
    { requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' } },
  )
    .input(adminUploadCreateInput)
    .output(uploadTicketOutputSchema),
  append: defineProcedure(
    { method: 'POST', path: '/admin/uploads/append' },
    { requestTimeoutMs: TUS_APPEND_TIMEOUT_MS },
  )
    .input(uploadAppendInputSchema)
    .output(uploadAppendOutputSchema),
  status: defineProcedure({ method: 'POST', path: '/admin/uploads/status' })
    .input(uploadStatusInputSchema)
    .output(uploadStatusOutputSchema),
  terminate: defineProcedure({ method: 'POST', path: '/admin/uploads/terminate' })
    .input(uploadTerminateInputSchema)
    .output(voidOutput),
}

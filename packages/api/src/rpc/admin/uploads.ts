import { adminUploadCreateInput } from '../../contracts/admin/uploads'
import {
  TUS_APPEND_TIMEOUT_MS,
  uploadAppendInputSchema,
  uploadAppendOutputSchema,
  uploadStatusInputSchema,
  uploadStatusOutputSchema,
  uploadTerminateInputSchema,
  uploadTicketOutputSchema,
  voidOutput,
} from '../../contracts/primitives'
import { defineMutation } from '../define-procedure'

export const adminUploadsContract = {
  create: defineMutation({ requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' } })
    .input(adminUploadCreateInput)
    .output(uploadTicketOutputSchema),
  append: defineMutation({ requestTimeoutMs: TUS_APPEND_TIMEOUT_MS })
    .input(uploadAppendInputSchema)
    .output(uploadAppendOutputSchema),
  status: defineMutation().input(uploadStatusInputSchema).output(uploadStatusOutputSchema),
  terminate: defineMutation().input(uploadTerminateInputSchema).output(voidOutput),
}

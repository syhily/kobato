import { authFlowOutputSchema } from '@kobato/api/contracts/account/auth'
import {
  setupInstallInput,
  setupRestoreInput,
  setupRestoreOutputSchema,
  setupStatusInput,
  setupStatusOutputSchema,
  setupUploadCreateInput,
  setupVerifyTokenInput,
  setupVerifyTokenOutputSchema,
} from '@kobato/api/contracts/account/setup'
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
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const accountSetupContract = {
  status: defineQuery({ installGateExempt: true }).input(setupStatusInput).output(setupStatusOutputSchema),
  verifyToken: defineMutation({ installGateExempt: true })
    .input(setupVerifyTokenInput)
    .output(setupVerifyTokenOutputSchema),
  install: defineMutation({ installGateExempt: true }).input(setupInstallInput).output(authFlowOutputSchema),
  restore: defineMutation({
    requestTimeoutMs: 30 * 60_000,
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
    installGateExempt: true,
  })
    .input(setupRestoreInput)
    .output(setupRestoreOutputSchema),
  uploads: {
    create: defineMutation({
      requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
      installGateExempt: true,
    })
      .input(setupUploadCreateInput)
      .output(uploadTicketOutputSchema),
    append: defineMutation({ requestTimeoutMs: TUS_APPEND_TIMEOUT_MS, installGateExempt: true })
      .input(uploadAppendInputSchema)
      .output(uploadAppendOutputSchema),
    status: defineMutation({ installGateExempt: true }).input(uploadStatusInputSchema).output(uploadStatusOutputSchema),
    terminate: defineMutation({ installGateExempt: true }).input(uploadTerminateInputSchema).output(voidOutput),
  },
}

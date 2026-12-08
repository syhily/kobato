import { authFlowOutputSchema } from '@kobato/api/contracts/account/auth'
import {
  BACKUP_FILE_MAX_BYTES,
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
import { defineProcedure } from '@kobato/api/rpc/define-procedure'

export const accountSetupContract = {
  status: defineProcedure({ method: 'GET', path: '/setup/status' }, { installGateExempt: true })
    .input(setupStatusInput)
    .output(setupStatusOutputSchema),
  verifyToken: defineProcedure({ method: 'POST', path: '/setup/verify-token' }, { installGateExempt: true })
    .input(setupVerifyTokenInput)
    .output(setupVerifyTokenOutputSchema),
  install: defineProcedure({ method: 'POST', path: '/setup/install' }, { installGateExempt: true })
    .input(setupInstallInput)
    .output(authFlowOutputSchema),
  restore: defineProcedure(
    { method: 'POST', path: '/setup/restore' },
    {
      requestTimeoutMs: 30 * 60_000,
      requestBodyLimit: { maxBytes: BACKUP_FILE_MAX_BYTES, messageKey: 'backup.error.uploadTooLarge' },
      installGateExempt: true,
    },
  )
    .input(setupRestoreInput)
    .output(setupRestoreOutputSchema),
  uploads: {
    create: defineProcedure(
      { method: 'POST', path: '/setup/uploads/create' },
      { requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' }, installGateExempt: true },
    )
      .input(setupUploadCreateInput)
      .output(uploadTicketOutputSchema),
    append: defineProcedure(
      { method: 'POST', path: '/setup/uploads/append' },
      { requestTimeoutMs: TUS_APPEND_TIMEOUT_MS, installGateExempt: true },
    )
      .input(uploadAppendInputSchema)
      .output(uploadAppendOutputSchema),
    status: defineProcedure({ method: 'POST', path: '/setup/uploads/status' }, { installGateExempt: true })
      .input(uploadStatusInputSchema)
      .output(uploadStatusOutputSchema),
    terminate: defineProcedure({ method: 'POST', path: '/setup/uploads/terminate' }, { installGateExempt: true })
      .input(uploadTerminateInputSchema)
      .output(voidOutput),
  },
}

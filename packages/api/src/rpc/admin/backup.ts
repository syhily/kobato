import {
  adminBackupCreateInput,
  adminBackupCreateOutputDto,
  adminBackupDeleteInput,
  adminBackupDownloadInput,
  adminBackupDownloadOutput,
  adminBackupListInput,
  adminBackupListOutputDto,
  adminBackupRestoreInput,
  adminBackupRestoreOutputDto,
  adminBackupStatusOutputDto,
  adminBackupUploadRestoreDecryptInput,
  adminBackupUploadRestoreDecryptOutputDto,
  adminBackupUploadRestoreInput,
  adminBackupUploadRestoreOutputDto,
  restoreJobStatusDto,
  restoreProgressDto,
} from '@kobato/api/contracts/admin/backup'
import { successDto } from '@kobato/api/contracts/primitives'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const ADMIN_BACKUP_DOWNLOAD_RPC_PATH = '/rpc/admin/backup/download'

export const adminBackupContract = {
  status: defineQuery().output(adminBackupStatusOutputDto),
  list: defineQuery().input(adminBackupListInput).output(adminBackupListOutputDto),
  create: defineMutation({ requestTimeoutMs: 30 * 60_000 })
    .input(adminBackupCreateInput)
    .output(adminBackupCreateOutputDto),
  restore: defineMutation({ requestTimeoutMs: 30 * 60_000 })
    .input(adminBackupRestoreInput)
    .output(adminBackupRestoreOutputDto),
  delete: defineMutation().input(adminBackupDeleteInput).output(successDto),
  restoreStatus: defineQuery().output(restoreJobStatusDto),
  restoreProgress: defineQuery().output(restoreProgressDto),
  uploadRestoreDecrypt: defineMutation({
    requestTimeoutMs: 30 * 60_000,
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(adminBackupUploadRestoreDecryptInput)
    .output(adminBackupUploadRestoreDecryptOutputDto),
  uploadRestore: defineMutation({
    requestTimeoutMs: 30 * 60_000,
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(adminBackupUploadRestoreInput)
    .output(adminBackupUploadRestoreOutputDto),
  download: defineQuery({ csrfExempt: true }).input(adminBackupDownloadInput).output(adminBackupDownloadOutput),
}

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
  status: defineQuery({ access: 'admin' }).output(adminBackupStatusOutputDto),
  list: defineQuery({ access: 'admin' }).input(adminBackupListInput).output(adminBackupListOutputDto),
  create: defineMutation({ access: 'admin', requestTimeoutMs: 30 * 60_000 })
    .input(adminBackupCreateInput)
    .output(adminBackupCreateOutputDto),
  restore: defineMutation({ access: 'admin', requestTimeoutMs: 30 * 60_000 })
    .input(adminBackupRestoreInput)
    .output(adminBackupRestoreOutputDto),
  delete: defineMutation({ access: 'admin' }).input(adminBackupDeleteInput).output(successDto),
  restoreStatus: defineQuery({ access: 'admin' }).output(restoreJobStatusDto),
  restoreProgress: defineQuery({ access: 'admin' }).output(restoreProgressDto),
  uploadRestoreDecrypt: defineMutation({
    access: 'admin',
    requestTimeoutMs: 30 * 60_000,
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(adminBackupUploadRestoreDecryptInput)
    .output(adminBackupUploadRestoreDecryptOutputDto),
  uploadRestore: defineMutation({
    access: 'admin',
    requestTimeoutMs: 30 * 60_000,
    requestBodyLimit: { maxBytes: 64 * 1024, messageKey: 'error.api.payloadTooLarge' },
  })
    .input(adminBackupUploadRestoreInput)
    .output(adminBackupUploadRestoreOutputDto),
  download: defineQuery({ access: 'admin', csrfExempt: true })
    .input(adminBackupDownloadInput)
    .output(adminBackupDownloadOutput),
}

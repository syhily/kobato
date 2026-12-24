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
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const ADMIN_BACKUP_DOWNLOAD_RPC_PATH = '/rpc/admin/backup/download'

export const adminBackupContract = {
  status: defineQuery({ access: 'admin' }).output(adminBackupStatusOutputDto),
  list: defineQuery({ access: 'admin' }).input(adminBackupListInput).output(adminBackupListOutputDto),
  create: defineMutation({ access: 'admin', requestTimeoutMs: 30 * 60_000 })
    .input(adminBackupCreateInput)
    .output(adminBackupCreateOutputDto)
    .meta(
      auditMeta(adminBackupCreateInput, adminBackupCreateOutputDto, {
        resourceType: 'backup',
        action: 'backup_created',
        resourceId: (_input, output) => output.fileName,
      }),
    ),
  restore: defineMutation({ access: 'admin', requestTimeoutMs: 30 * 60_000 })
    .input(adminBackupRestoreInput)
    .output(adminBackupRestoreOutputDto),
  delete: defineMutation({ access: 'admin' })
    .input(adminBackupDeleteInput)
    .output(successDto)
    .meta(
      auditMeta(adminBackupDeleteInput, successDto, {
        resourceType: 'backup',
        action: 'backup_deleted',
        resourceId: (input) => input.key,
      }),
    ),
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

import { binaryOutput, fileSchema } from '@kobato/api/contracts/primitives'
import z from 'zod'

export type UploadRestoreResponse = { accepted: true } | { encrypted: true; token: string }

export const restoreProgressStageDto = z.enum([
  'decrypting',
  'extracting',
  'draining',
  'restoring',
  'completed',
  'failed',
  'idle',
])
export type RestoreProgressStage = z.output<typeof restoreProgressStageDto>

export const restoreProgressDto = z.object({
  stage: restoreProgressStageDto,
  percent: z.number().nullable(),
  error: z.string().trim().optional(),
})
export type RestoreProgressDto = z.output<typeof restoreProgressDto>

export const restoreJobStatusDto = z.object({
  phase: z.enum(['idle', 'draining', 'restoring', 'completed', 'failed']),
  startedAt: z.string().trim(),
  error: z.string().trim().optional(),
  configApplied: z.boolean().optional(),
})
export type RestoreJobStatusDto = z.output<typeof restoreJobStatusDto>

export const backupFileDto = z.object({
  key: z.string().trim(),
  fileName: z.string().trim(),
  size: z.number(),
  lastModified: z.string().trim(),
  encrypted: z.boolean(),
})
export type BackupFileDto = z.output<typeof backupFileDto>

export const adminBackupStatusOutputDto = z.object({ primaryDriver: z.enum(['s3', 'local']) })
export type AdminBackupStatusOutput = z.output<typeof adminBackupStatusOutputDto>

export const adminBackupListInput = z
  .object({ limit: z.number().optional(), continuationToken: z.string().trim().optional() })
  .optional()
export type AdminBackupListInput = z.output<typeof adminBackupListInput>

export const adminBackupListOutputDto = z.object({
  files: z.array(backupFileDto),
  nextContinuationToken: z.string().trim().optional(),
})
export type AdminBackupListOutput = z.output<typeof adminBackupListOutputDto>

export const adminBackupCreateInput = z
  .object({
    // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a passphrase keeps its exact bytes
    password: z.string().min(8, 'admin.settings.backup.error.encryptionPasswordTooShort').max(512).optional(),
  })
  .optional()
export type AdminBackupCreateInput = z.output<typeof adminBackupCreateInput>

export const adminBackupCreateOutputDto = z.object({
  fileName: z.string().trim(),
  size: z.number(),
  timestamp: z.string().trim(),
})
export type AdminBackupCreateOutput = z.output<typeof adminBackupCreateOutputDto>

export const adminBackupDeleteInput = z.object({ key: z.string().trim() })
export type AdminBackupDeleteInput = z.output<typeof adminBackupDeleteInput>

export const adminBackupRestoreInput = z.object({
  key: z.string().trim(),
  // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a passphrase keeps its exact bytes
  password: z.string().max(512).optional(),
})
export type AdminBackupRestoreInput = z.output<typeof adminBackupRestoreInput>

export const adminBackupRestoreOutputDto = z.union([
  z.object({ accepted: z.boolean() }),
  z.object({ passwordRequired: z.boolean() }),
])
export type AdminBackupRestoreOutput = z.output<typeof adminBackupRestoreOutputDto>

// oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a passphrase keeps its exact bytes
export const adminBackupUploadRestoreDecryptInput = z.object({ token: z.string().trim(), password: z.string() })
export type AdminBackupUploadRestoreDecryptInput = z.output<typeof adminBackupUploadRestoreDecryptInput>

export const adminBackupUploadRestoreDecryptOutputDto = z.object({ accepted: z.boolean() })
export type AdminBackupUploadRestoreDecryptOutput = z.output<typeof adminBackupUploadRestoreDecryptOutputDto>

export const adminBackupUploadRestoreInput = z.object({ file: fileSchema })
export type AdminBackupUploadRestoreInput = z.output<typeof adminBackupUploadRestoreInput>

export const adminBackupUploadRestoreOutputDto = z.union([
  z.strictObject({ accepted: z.literal(true) }),
  z.strictObject({ encrypted: z.literal(true), token: z.string().trim() }),
])
export type AdminBackupUploadRestoreOutput = z.output<typeof adminBackupUploadRestoreOutputDto>

export const adminBackupDownloadInput = z.object({ key: z.string().trim() })
export type AdminBackupDownloadInput = z.output<typeof adminBackupDownloadInput>

export const adminBackupDownloadOutput = binaryOutput
export type AdminBackupDownloadOutput = z.output<typeof adminBackupDownloadOutput>

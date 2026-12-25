import type { Database } from '@kobato/db/sqlite/database'
import type { StagedBackup } from '@kobato/server/domains/backup/restore'
import type { RestoreWorkflowPorts } from '@kobato/server/infra/runtime'

import { getBackupStream as readBackupStream } from '@kobato/server/domains/backup/backup'
import {
  claimEncryptedUploadForDecrypt,
  endDecryptClaim,
  parkEncryptedUpload,
  releaseEncryptedUpload,
} from '@kobato/server/domains/backup/pending-uploads'
import {
  assertStagedBackupContainsAdmin,
  EncryptedBackupPasswordRequired,
  restoreFromStagedBackup,
  stageBackup,
} from '@kobato/server/domains/backup/restore'
import {
  consumeRestoreJobReport,
  peekRestoreJobPhase,
  withRestoreClaim,
} from '@kobato/server/domains/backup/restore-machine'
import {
  beginStagingProgress,
  endStagingProgress,
  reportStagingProgress,
} from '@kobato/server/domains/backup/restore-progress'
import { descriptorFor, DomainError } from '@kobato/server/infra/http/errors'
import { nodeReadableFromFetchBody } from '@kobato/server/infra/http/web-stream'
import { getLogger } from '@kobato/server/infra/logger'
import { createReadStream, rmSync } from 'node:fs'

const log = getLogger('backup.upload-restore')

export type StagedRestoreAfterReopen = (db: Database, fileName: string) => Promise<void> | void

interface StagedRestoreOptions {
  withAnalytics?: boolean
  afterReopen?: StagedRestoreAfterReopen
  restoreFn?: (
    staged: StagedBackup,
    fileName: string,
    options: { withAnalytics?: boolean },
  ) => Promise<{ configApplied: boolean }>
}

interface StageUploadedBackupOptions {
  allowAnalyticsOnly: boolean
  password?: string
  parkEncrypted?: boolean
}

export async function stageUploadedBackup(
  file: File,
  options: StageUploadedBackupOptions,
): Promise<StagedBackup | { encrypted: true; token: string }> {
  const progressOwned = beginStagingProgress()
  let staged: StagedBackup
  try {
    staged = await stageBackup(nodeReadableFromFetchBody(file.stream()), {
      password: options.password,
      onProgress: progressOwned
        ? (stage, doneBytes, totalBytes) => reportStagingProgress(stage, doneBytes, totalBytes)
        : undefined,
    })
  } catch (error) {
    if (error instanceof EncryptedBackupPasswordRequired) {
      if (options.parkEncrypted === false) {
        rmSync(error.dir, { recursive: true, force: true })
        throw new DomainError('BAD_REQUEST', descriptorFor('backup.error.passwordMissingUpload'))
      }
      try {
        const token = parkEncryptedUpload({ dir: error.dir, uploadPath: error.uploadPath, fileName: file.name })
        return { encrypted: true, token }
      } catch (parkError) {
        rmSync(error.dir, { recursive: true, force: true })
        throw parkError
      }
    }
    if (error instanceof DomainError) {
      throw error
    }
    throw new DomainError('BAD_REQUEST', descriptorFor('backup.error.invalidFile'))
  } finally {
    if (progressOwned) {
      endStagingProgress()
    }
  }
  if (!options.allowAnalyticsOnly || staged.content !== null) {
    try {
      await assertStagedBackupContainsAdmin(staged)
    } catch {
      rmSync(staged.dir, { recursive: true, force: true })
      throw new DomainError('BAD_REQUEST', descriptorFor('backup.error.invalidFileNoAdmin'))
    }
  }
  return staged
}

export async function startRestoreFromStaged(
  staged: StagedBackup,
  fileName: string,
  options: StagedRestoreOptions = {},
): Promise<'started' | 'busy'> {
  const runRestore = options.restoreFn ?? restoreFromStagedBackup
  const outcome = await withRestoreClaim(async () => ({
    restoreFn: async () => {
      const result = await runRestore(staged, fileName, { withAnalytics: options.withAnalytics })
      log.info('Restore from uploaded backup completed', { configApplied: result.configApplied })
      return result
    },
    afterReopenFn:
      options.afterReopen === undefined
        ? undefined
        : async (db: Database) => {
            await options.afterReopen?.(db, fileName)
          },
    onFailureFn: () => {
      rmSync(staged.dir, { recursive: true, force: true })
    },
  }))
  if (outcome === 'busy') {
    rmSync(staged.dir, { recursive: true, force: true })
    return 'busy'
  }
  return 'started'
}

export async function restoreSetupUploadedBackup(
  staged: StagedBackup,
  fileName: string,
  afterReopen: (db: Database) => Promise<void> | void,
): Promise<{ accepted: true }> {
  const outcome = await withRestoreClaim(async () => ({
    restoreFn: () => restoreFromStagedBackup(staged, fileName, { withAnalytics: false }),
    afterReopenFn: async (db) => afterReopen(db),
    onFailureFn: () => {
      rmSync(staged.dir, { recursive: true, force: true })
    },
  }))
  if (outcome === 'busy') {
    rmSync(staged.dir, { recursive: true, force: true })
    throw new DomainError('CONFLICT', descriptorFor('backup.error.restoreRunning'))
  }
  return { accepted: true }
}

export async function decryptParkedUploadAndRestore(
  input: { token: string; password: string },
  options: Pick<StagedRestoreOptions, 'afterReopen'> & { workflowPorts?: RestoreWorkflowPorts } = {},
): Promise<{ accepted: true }> {
  const { token, password } = input
  if (token === '' || password === '') {
    throw new DomainError('BAD_REQUEST', descriptorFor('backup.error.passwordMissing'))
  }
  if (password.length > 512) {
    throw new DomainError('BAD_REQUEST', descriptorFor('backup.error.passwordTooLong'))
  }

  const claim = claimEncryptedUploadForDecrypt(token)
  if (!claim.ok) {
    if (claim.reason === 'in-flight') {
      throw new DomainError('CONFLICT', descriptorFor('backup.error.decryptInProgress'))
    }
    throw new DomainError('GONE', descriptorFor('backup.error.uploadExpired'))
  }
  const parked = claim.entry

  const workflow = options.workflowPorts ?? defaultRestoreWorkflowPorts
  let fate: 'keep' | 'release' = 'release'
  try {
    const progressOwned = beginStagingProgress()
    let staged: StagedBackup
    try {
      const onProgress = progressOwned
        ? (stage: 'decrypting' | 'extracting', doneBytes: number, totalBytes: number | null) =>
            reportStagingProgress(stage, doneBytes, totalBytes)
        : undefined
      staged = workflow.stageBackupSource
        ? await workflow.stageBackupSource(createReadStream(parked.uploadPath), { password, onProgress })
        : await stageBackup(createReadStream(parked.uploadPath), { password, onProgress })
    } catch (error) {
      if (error instanceof DomainError && error.descriptor.messageKey === 'backup.error.passwordWrong') {
        fate = 'keep'
        throw error
      }
      if (error instanceof DomainError) {
        throw new DomainError('GONE', error.descriptor, error.issues)
      }
      throw new DomainError('GONE', descriptorFor('backup.error.invalidFileReupload'))
    } finally {
      if (progressOwned) {
        endStagingProgress()
      }
    }

    try {
      await (workflow.assertStagedBackupContainsAdmin ?? assertStagedBackupContainsAdmin)(staged)
    } catch {
      rmSync(staged.dir, { recursive: true, force: true })
      throw new DomainError('GONE', descriptorFor('backup.error.invalidFileNoAdminReupload'))
    }

    const outcome = await startRestoreFromStaged(staged, parked.fileName, {
      afterReopen: options.afterReopen,
      restoreFn: workflow.restoreFromStaged,
    })
    if (outcome === 'busy') {
      fate = 'keep'
      throw new DomainError('CONFLICT', descriptorFor('backup.error.restoreRunning'))
    }
    return { accepted: true }
  } finally {
    if (fate === 'keep') {
      endDecryptClaim(token)
    } else {
      releaseEncryptedUpload(token)
    }
  }
}

export const defaultRestoreWorkflowPorts: RestoreWorkflowPorts = {
  peekRestoreJobPhase: () => peekRestoreJobPhase(),
  consumeRestoreJobReport: () => consumeRestoreJobReport(),
  stageUploadedBackup: (file, options) => stageUploadedBackup(file, options),
  startRestoreFromStaged: (staged, fileName, options) => startRestoreFromStaged(staged, fileName, options),
  restoreSetupUploadedBackup: (staged, fileName, afterReopen) =>
    restoreSetupUploadedBackup(staged, fileName, afterReopen),
  getBackupStream: (db, timestamp, runtime) => readBackupStream(db, timestamp, runtime),
  stageBackupSource: (source, options) => stageBackup(source, options),
  assertStagedBackupContainsAdmin: (staged) => assertStagedBackupContainsAdmin(staged),
  restoreFromStaged: (staged, fileName, options) => restoreFromStagedBackup(staged, fileName, options),
}

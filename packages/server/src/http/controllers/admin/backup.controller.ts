import type { AuditContext } from '@kobato/server/domains/audit/types'
import type { StagedRestoreAfterReopen } from '@kobato/server/domains/backup/upload-restore'

import { adminBackupContract } from '@kobato/api/rpc/admin/backup'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import {
  createManualBackup,
  deleteBackup,
  getBackupStream,
  isBackupEncrypted,
  isValidBackupKey,
  listBackups,
  resolveStoredEncryptionPassword,
} from '@kobato/server/domains/backup/backup'
import {
  EncryptedBackupPasswordRequired,
  restoreFromStagedBackup,
  stageBackup,
} from '@kobato/server/domains/backup/restore'
import { consumeRestoreJobReport, withRestoreClaim } from '@kobato/server/domains/backup/restore-machine'
import {
  beginStagingProgress,
  endStagingProgress,
  peekRestoreProgress,
  reportStagingProgress,
} from '@kobato/server/domains/backup/restore-progress'
import {
  decryptParkedUploadAndRestore,
  defaultRestoreWorkflowPorts,
} from '@kobato/server/domains/backup/upload-restore'
import { implementForAccess, rateLimitByIp } from '@kobato/server/http/orpc-base'
import { claimedFile, claimStagedUpload } from '@kobato/server/http/staged-upload-claim'
import { descriptorFor, DomainError } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { nodeStreamToWeb } from '@kobato/server/infra/node-streams'
import { rmSync } from 'node:fs'

const log = getLogger('backup.controller')

const DECRYPT_RATE_LIMIT_BUCKET = { windowSeconds: 3600, maxAttempts: 30 }

const impl = implementForAccess(
  {
    status: adminBackupContract.status,
    list: adminBackupContract.list,
    create: adminBackupContract.create,
    restore: adminBackupContract.restore,
    delete: adminBackupContract.delete,
    restoreStatus: adminBackupContract.restoreStatus,
    restoreProgress: adminBackupContract.restoreProgress,
    download: adminBackupContract.download,
  },
  'admin',
)
const uploadImpl = implementForAccess({ uploadRestore: adminBackupContract.uploadRestore }, 'admin').use(
  rateLimitByIp('backup-restore-upload', { windowSeconds: 3600, maxAttempts: 30 }),
)
const decryptImpl = implementForAccess({ uploadRestoreDecrypt: adminBackupContract.uploadRestoreDecrypt }, 'admin').use(
  rateLimitByIp('backup-restore-decrypt', DECRYPT_RATE_LIMIT_BUCKET),
)

function assertValidBackupKey(key: string): void {
  if (!isValidBackupKey(key)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('backup.error.invalidKey'))
  }
}

function assertRestoreNotRunning(ports: typeof defaultRestoreWorkflowPorts): void {
  const phase = ports.peekRestoreJobPhase().phase
  if (phase === 'draining' || phase === 'restoring') {
    throw new DomainError('CONFLICT', descriptorFor('backup.error.restoreRunning'))
  }
}

function recordRestoredAudit(context: AuditContext): StagedRestoreAfterReopen {
  return (_db, fileName) => {
    recordAuditEventFromContext(context, {
      action: 'backup_restored',
      resourceType: 'backup',
      resourceId: fileName,
    })
  }
}

const status = impl.status.handler(async ({ context }) => {
  return { primaryDriver: context.storage.activeBackend().driver }
})

const list = impl.list.handler(async ({ input, context }) => {
  return listBackups(context.db, context.runtime, input?.limit, input?.continuationToken)
})

const create = impl.create.handler(async ({ input, context }) => {
  const result = await createManualBackup(context.db, context.runtime, { passwordOverride: input?.password })
  return result
})

const delete_ = impl.delete.handler(async ({ input, context }) => {
  assertValidBackupKey(input.key)
  await deleteBackup(context.db, input.key, context.runtime)
  return { success: true }
})

const restore = impl.restore.handler(async ({ input, context }) => {
  assertValidBackupKey(input.key)
  const encrypted = await isBackupEncrypted(context.db, input.key)
  const explicitPassword = input.password?.trim() || null
  const password = explicitPassword ?? (encrypted ? resolveStoredEncryptionPassword(context.settings) : null)
  if (encrypted && password === null) {
    return { passwordRequired: true }
  }
  if (encrypted && explicitPassword !== null) {
    const passwordLimit = await context.rateLimits.tryBackupRestorePassword(context.viewer.id, input.key)
    if (passwordLimit.exceeded) {
      throw new DomainError('TOO_MANY_REQUESTS', descriptorFor('backup.error.passwordAttempts'))
    }
  }

  const workflow = context.runtime.integrations.restore
  const outcome = await withRestoreClaim(async () => {
    const { stream } = workflow?.getBackupStream
      ? await workflow.getBackupStream(context.db, input.key, context.runtime)
      : await getBackupStream(context.db, input.key, context.runtime)
    const progressOwned = beginStagingProgress()
    const onProgress = progressOwned
      ? (stage: 'decrypting' | 'extracting', doneBytes: number, totalBytes: number | null) =>
          reportStagingProgress(stage, doneBytes, totalBytes)
      : undefined
    let staged
    try {
      staged =
        workflow?.stageBackupSource !== undefined
          ? await workflow.stageBackupSource(stream, { password: password ?? undefined, onProgress })
          : await stageBackup(stream, { password: password ?? undefined, onProgress })
    } catch (error) {
      if (error instanceof EncryptedBackupPasswordRequired) {
        rmSync(error.dir, { recursive: true, force: true })
        return null
      }
      if (
        encrypted &&
        explicitPassword === null &&
        error instanceof DomainError &&
        error.descriptor.messageKey === 'backup.error.passwordWrong'
      ) {
        return null
      }
      throw error
    } finally {
      if (progressOwned) {
        endStagingProgress()
      }
    }
    const runRestore = workflow?.restoreFromStaged ?? restoreFromStagedBackup
    return {
      restoreFn: () => runRestore(staged, input.key),
      afterReopenFn: async () => {
        recordAuditEventFromContext(context, {
          action: 'backup_restored',
          resourceType: 'backup',
          resourceId: input.key,
        })
        log.info('Restore completed', { key: input.key })
      },
      onFailureFn: () => {
        rmSync(staged.dir, { recursive: true, force: true })
      },
    }
  })
  if (outcome === 'busy') {
    throw new DomainError('CONFLICT', descriptorFor('backup.error.restoreRunning'))
  }
  if (outcome === 'declined') {
    return { passwordRequired: true }
  }

  return { accepted: true }
})

const restoreStatus = impl.restoreStatus.handler(async () => {
  return consumeRestoreJobReport()
})

const restoreProgress = impl.restoreProgress.handler(async () => {
  return peekRestoreProgress()
})

const uploadRestoreDecrypt = decryptImpl.uploadRestoreDecrypt.handler(async ({ input, context }) => {
  return decryptParkedUploadAndRestore(input, {
    afterReopen: recordRestoredAudit(context),
    workflowPorts: context.runtime.integrations.restore,
  })
})

const uploadRestore = uploadImpl.uploadRestore.handler(async ({ input, context, signal }) => {
  const restorePorts = context.runtime.integrations.restore ?? defaultRestoreWorkflowPorts
  assertRestoreNotRunning(restorePorts)
  const { staged, fileName } = await claimStagedUpload(
    context,
    { id: input.uploadId, scope: 'admin', kind: 'backup', ownerKey: context.viewer.id, signal },
    async (claimed) => {
      const file = await claimedFile(claimed)
      return {
        staged: await restorePorts.stageUploadedBackup(file, { allowAnalyticsOnly: true }),
        fileName: claimed.fileName,
      }
    },
  )
  if ('encrypted' in staged) {
    return staged
  }
  const outcome = await restorePorts.startRestoreFromStaged(staged, fileName, {
    afterReopen: recordRestoredAudit(context),
  })
  if (outcome === 'busy') {
    throw new DomainError('CONFLICT', descriptorFor('backup.error.restoreRunning'))
  }
  return { accepted: true as const }
})

const download = impl.download.handler(async ({ input, context }) => {
  assertValidBackupKey(input.key)
  const { stream, byteSize, encrypted, fileName } = await getBackupStream(context.db, input.key, context.runtime)
  const safeFileName = fileName.replace(/[^A-Za-z0-9._-]/g, '_')
  context.responseHeaders.set('Content-Type', encrypted ? 'application/octet-stream' : 'application/gzip')
  context.responseHeaders.set('Content-Disposition', `attachment; filename="${safeFileName}"`)
  context.responseHeaders.set('Content-Length', String(byteSize))
  recordAuditEventFromContext(context, {
    action: 'backup_downloaded',
    resourceType: 'backup',
    resourceId: input.key,
  })
  return nodeStreamToWeb(stream)
})

export const adminBackupRouter = {
  ...impl.router({ status, list, create, restore, delete: delete_, restoreStatus, restoreProgress, download }),
  ...uploadImpl.router({ uploadRestore }),
  ...decryptImpl.router({ uploadRestoreDecrypt }),
}

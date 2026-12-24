import type { SetupVerifyTokenError, SetupVerifyTokenOutput } from '@kobato/api/contracts/account/setup'
import type { AuthFlowError } from '@kobato/server/domains/auth/services/shared'

import { BACKUP_FILE_MAX_BYTES } from '@kobato/api/contracts/account/setup'
import { TUS_BASE_PATHS } from '@kobato/api/contracts/primitives'
import { accountSetupContract } from '@kobato/api/rpc/account/setup'
import { findFirstAdminUser as findFirstAdmin } from '@kobato/db/sqlite/operations/identity/user'
import { recordAuditEvent } from '@kobato/server/domains/audit/services/record'
import { signUpAdminSchema } from '@kobato/server/domains/auth/schema'
import { signUpInitialAdminWithSession } from '@kobato/server/domains/auth/services/setup'
import { authFlowError, authFlowValidationError } from '@kobato/server/domains/auth/services/shared'
import { getSetupToken, liveSetupToken, verifySetupToken } from '@kobato/server/domains/auth/setup-token'
import { peekRestoreJobPhase } from '@kobato/server/domains/backup/restore-machine'
import { restoreSetupUploadedBackup, stageUploadedBackup } from '@kobato/server/domains/backup/upload-restore'
import { refreshBlogSettings } from '@kobato/server/domains/settings/services/hydrate'
import { authFlowOutputOf } from '@kobato/server/http/controllers/account/auth-shared'
import { setupGuard, verifiedForLiveToken } from '@kobato/server/http/controllers/account/setup-shared'
import {
  admitStagedUpload,
  stagedUploadProcedures,
  stagedUploadTicket,
} from '@kobato/server/http/controllers/uploads-shared'
import { implementPublic, localizedOrpcErrorDescriptor, rateLimitByIp } from '@kobato/server/http/orpc-base'
import { claimedFile, claimStagedUpload } from '@kobato/server/http/staged-upload-claim'
import { sha256 as setupTokenFingerprint } from '@kobato/server/infra/crypto/tokens'
import { ActionFailure, descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { tryKeyedRateLimit } from '@kobato/server/infra/rate-limit'

const log = getLogger('setup.controller')

const SETUP_VERIFY_BUCKET = { windowSeconds: 3600, maxAttempts: 10 }

function verifyError(flow: AuthFlowError, status?: 429): SetupVerifyTokenError {
  return {
    kind: 'error',
    message: flow.message,
    ...(flow.descriptor === undefined ? {} : { descriptor: flow.descriptor }),
    ...(status === undefined ? {} : { status }),
  }
}

const status = implementPublic(accountSetupContract).status.handler(async ({ context }) => {
  try {
    await getSetupToken(context.db)
  } catch {}
  const csrfToken = context.session.get('csrfToken')
  const live = await liveSetupToken(context.db)
  return {
    setupTokenVerified:
      context.session.get('setupTokenVerified') === true &&
      live !== null &&
      context.session.get('setupTokenVerifiedFor') === setupTokenFingerprint(live),
    csrfToken: typeof csrfToken === 'string' ? csrfToken : null,
  }
})

const verifyToken = implementPublic(accountSetupContract).verifyToken.handler(
  async ({ input, context }): Promise<SetupVerifyTokenOutput> => {
    const { exceeded } = await tryKeyedRateLimit(
      `rate-limit:setup-verify:${context.clientAddress}`,
      SETUP_VERIFY_BUCKET,
    )
    if (exceeded) {
      return verifyError(authFlowError('auth.setup.error.rateLimited'), 429)
    }
    if (!input.token) {
      return verifyError(authFlowError('auth.setup.error.tokenRequired'))
    }
    const isValid = await verifySetupToken(context.db, input.token)
    if (!isValid) {
      return verifyError(authFlowError('auth.setup.error.tokenInvalid'))
    }
    context.session.set('setupTokenVerified', true)
    context.session.set('setupTokenVerifiedFor', setupTokenFingerprint(input.token))
    return { kind: 'verified' }
  },
)

const install = implementPublic(accountSetupContract).install.handler(async ({ input, context }) => {
  if (context.session.get('setupTokenVerified') !== true) {
    return authFlowOutputOf(authFlowError('auth.setup.error.tokenNotVerified'), context)
  }
  if (!(await verifiedForLiveToken(context))) {
    return authFlowOutputOf(authFlowError('auth.setup.error.tokenExpired'), context)
  }
  const parsed = signUpAdminSchema.safeParse({
    title: input.title,
    name: input.name,
    email: input.email,
    password: input.password,
    locale: input.locale,
  })
  if (!parsed.success) {
    return authFlowOutputOf(authFlowValidationError('auth.setup.error.formIncomplete', parsed.error.issues), context)
  }
  const result = await signUpInitialAdminWithSession(context.db, {
    ...parsed.data,
    session: context.session,
    request: context.request,
    clientAddress: context.clientAddress,
  })
  return authFlowOutputOf(result, context)
})

const restoreImpl = implementPublic({ restore: accountSetupContract.restore })
  .use(setupGuard)
  .use(rateLimitByIp('setupRestore', { windowSeconds: 3600, maxAttempts: 5 }))

const restore = restoreImpl.restore.handler(async ({ input, context, signal }) => {
  const restorePhase = peekRestoreJobPhase().phase
  if (restorePhase === 'draining' || restorePhase === 'restoring') {
    throw new ActionFailure(409, descriptorFor('backup.error.restoreRunning'))
  }
  const rawPassword = input.password?.trim() ?? ''
  const { staged, fileName } = await claimStagedUpload(
    context,
    { id: input.uploadId, scope: 'account-setup', kind: 'setupBackup', ownerKey: context.session.id, signal },
    async (claimed) => {
      const file = await claimedFile(claimed)
      return {
        staged: await stageUploadedBackup(file, {
          allowAnalyticsOnly: false,
          password: rawPassword === '' ? undefined : rawPassword,
          parkEncrypted: false,
        }),
        fileName: claimed.fileName,
      }
    },
  )
  if ('encrypted' in staged) {
    throw new ActionFailure(400, descriptorFor('backup.error.passwordMissingUpload'))
  }
  return restoreSetupUploadedBackup(staged, fileName, async (db) => {
    const admin = await findFirstAdmin(db)
    if (!admin) {
      log.warn('Setup restore completed without an admin row; audit skipped', { fileName })
      return
    }
    try {
      await refreshBlogSettings(db)
    } catch (error) {
      log.warn('refreshBlogSettings failed after setup restore; continuing', {
        err: error instanceof Error ? error.message : String(error),
      })
    }
    recordAuditEvent({
      action: 'setup_restored',
      resourceType: 'backup',
      resourceId: fileName,
      actorId: admin.id,
      actorRole: admin.role,
      ipAddress: context.clientAddress,
      userAgent: context.request.headers.get('User-Agent'),
    })
    log.info('Setup restore completed', { adminId: String(admin.id) })
  })
})

const uploadsImpl = implementPublic(accountSetupContract).uploads.use(setupGuard)

const createUploadImpl = uploadsImpl.use(rateLimitByIp('setupUploadCreate', { windowSeconds: 3600, maxAttempts: 5 }))

const createUpload = createUploadImpl.create.handler(async ({ input, context }) => {
  if (input.file.byteLength > BACKUP_FILE_MAX_BYTES) {
    throw localizedOrpcErrorDescriptor(context, 'PAYLOAD_TOO_LARGE', descriptorFor('backup.error.uploadTooLarge'))
  }
  const record = await admitStagedUpload(context, {
    scope: 'account-setup',
    ownerKey: context.session.id,
    payload: input,
  })
  return stagedUploadTicket(record, TUS_BASE_PATHS['account-setup'])
})

const stagedUploads = stagedUploadProcedures({
  scope: 'account-setup',
  ownerKey: (context) => context.session.id,
})

const appendUpload = uploadsImpl.append.handler(stagedUploads.append)
const statusUpload = uploadsImpl.status.handler(stagedUploads.status)
const terminateUpload = uploadsImpl.terminate.handler(stagedUploads.terminate)

export const setupRouter = implementPublic(accountSetupContract).router({
  status,
  verifyToken,
  install,
  restore,
  uploads: { create: createUpload, append: appendUpload, status: statusUpload, terminate: terminateUpload },
})

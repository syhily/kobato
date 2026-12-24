import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession } from '@kobato/server/domains/auth/session-storage'
import type { HandlerContext } from '@kobato/server/http/request-context'

import { liveSetupToken } from '@kobato/server/domains/auth/setup-token'
import { getInstallState } from '@kobato/server/domains/settings/install-gate'
import { sha256 as setupTokenFingerprint } from '@kobato/server/infra/crypto/tokens'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { os } from '@orpc/server'

const setupContext = os.$context<HandlerContext>()

export interface SetupTokenContext {
  db: Database
  session: BlogSession
}

export async function verifiedForLiveToken(context: SetupTokenContext): Promise<boolean> {
  const live = await liveSetupToken(context.db)
  if (live === null || context.session.get('setupTokenVerifiedFor') !== setupTokenFingerprint(live)) {
    context.session.unset('setupTokenVerified')
    context.session.unset('setupTokenVerifiedFor')
    return false
  }
  return true
}

export const setupGuard = setupContext.middleware(async ({ context, next }) => {
  if ((await getInstallState(context.db)) === 'installed') {
    throw new DomainError('CONFLICT', descriptorFor('backup.error.siteInstalled'))
  }
  if (context.session.get('setupTokenVerified') !== true) {
    throw new DomainError('FORBIDDEN', descriptorFor('backup.error.setupTokenIncomplete'))
  }
  if (!(await verifiedForLiveToken(context))) {
    throw new DomainError('FORBIDDEN', descriptorFor('auth.setup.error.tokenExpired'))
  }
  return next({})
})

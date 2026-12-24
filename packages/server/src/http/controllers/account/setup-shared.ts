import type { Database } from '@kobato/db/sqlite/database'

import { os } from '@orpc/server'

import type { BlogSession } from '../../../domains/auth/session-storage'
import type { HandlerContext } from '../../request-context'

import { liveSetupToken } from '../../../domains/auth/setup-token'
import { getInstallState } from '../../../domains/settings/install-gate'
import { sha256 as setupTokenFingerprint } from '../../../infra/crypto/tokens'
import { ActionFailure, descriptorFor } from '../../../infra/http/errors'

const setupContext = os.$context<HandlerContext>()

export interface SetupTokenContext {
  db: Database
  session: BlogSession
  markSessionDirty(): void
}

export async function verifiedForLiveToken(context: SetupTokenContext): Promise<boolean> {
  const live = await liveSetupToken(context.db)
  if (live === null || context.session.get('setupTokenVerifiedFor') !== setupTokenFingerprint(live)) {
    context.session.unset('setupTokenVerified')
    context.session.unset('setupTokenVerifiedFor')
    context.markSessionDirty()
    return false
  }
  return true
}

export const setupGuard = setupContext.middleware(async ({ context, next }) => {
  if ((await getInstallState(context.db)) === 'installed') {
    throw new ActionFailure(409, descriptorFor('backup.error.siteInstalled'))
  }
  if (context.session.get('setupTokenVerified') !== true) {
    throw new ActionFailure(403, descriptorFor('backup.error.setupTokenIncomplete'))
  }
  if (!(await verifiedForLiveToken(context))) {
    throw new ActionFailure(403, descriptorFor('auth.setup.error.tokenExpired'))
  }
  return next({})
})

import type { Env } from '@kobato/server/http/hono-env'

import { TUS_BASE_PATHS } from '@kobato/api/contracts/primitives'
import { isBrandingAssetPath } from '@kobato/api/floor/assets/resource-routes'
import { getInstallState } from '@kobato/server/domains/settings/install-gate'
import { errorJsonResponse } from '@kobato/server/http/errors'
import { matchesTusBase } from '@kobato/server/http/middlewares/tus-response'
import { isInstallGateExemptRpcPath } from '@kobato/server/http/request/install-gate-rpc-path'
import { getLogger } from '@kobato/server/infra/logger'
import { defineMiddleware } from 'hono/handler'

const log = getLogger('install.gate')

const SETUP_TUS_BASE_PATH = TUS_BASE_PATHS['account-setup']

export interface InstallGatePolicy {
  exemptPaths: readonly string[]
  exemptPrefixes: readonly string[]
  redirect: string
}

function isRpcPath(pathname: string): boolean {
  return pathname === '/rpc' || pathname.startsWith('/rpc/')
}

function isDocumentExempt(pathname: string, policy: InstallGatePolicy): boolean {
  return policy.exemptPaths.includes(pathname) || policy.exemptPrefixes.some((prefix) => pathname.startsWith(prefix))
}

export function honoInstallGateMiddleware(policy?: InstallGatePolicy) {
  return defineMiddleware<Env>(async (c, next) => {
    const pathname = c.var.requestContext.url.pathname
    if (
      pathname === '/ready' ||
      isBrandingAssetPath(pathname) ||
      isInstallGateExemptRpcPath(c.req.path) ||
      matchesTusBase(c.req.path, SETUP_TUS_BASE_PATH)
    ) {
      return next()
    }
    if (!isRpcPath(pathname) && (policy === undefined || isDocumentExempt(pathname, policy))) {
      return next()
    }

    let state: Awaited<ReturnType<typeof getInstallState>>
    try {
      state = await getInstallState(c.var.requestContext.db)
    } catch (error) {
      log.error('Install gate failed to determine install state', { error })
      return errorJsonResponse(c, 503, 'error.api.serviceUnavailable')
    }

    if (state === 'installed') {
      return next()
    }
    if (policy !== undefined) {
      return c.redirect(policy.redirect, 303)
    }
    return errorJsonResponse(c, 503, 'error.api.serviceUnavailable')
  })
}

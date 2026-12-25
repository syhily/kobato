import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { RateLimitBucket, RateLimitSettings } from '@kobato/api/floor/settings/types'
import type { RpcProcedureAccess } from '@kobato/api/rpc/define-procedure'
import type { CommentTokenCookie } from '@kobato/server/domains/engagement/comments/comment-token'
import type { SessionUser } from '@kobato/server/domains/identity/types'
import type { ContractImplementer } from '@kobato/server/http/contract-implementation'
import type { AuthedHandlerContext, HandlerContext } from '@kobato/server/http/request-context'
import type { Meta, RouterContract } from '@orpc/contract'
import type { RateLimitMiddlewareOptions } from '@orpc/ratelimit'
import type { StandardHandlerInterceptor } from '@orpc/server/standard'

import { hasAtLeast, type Role } from '@kobato/api/floor/auth/roles'
import { getKobatoMeta, httpMethodOfProcedure } from '@kobato/api/rpc/define-procedure'
import {
  parseCommentTokensCookie,
  serializeCommentTokensCookie,
} from '@kobato/server/domains/engagement/comments/comment-token'
import {
  CSRF_HEADER,
  isCsrfValidationSkipped,
  isPathExempt,
  validateCsrfToken,
} from '@kobato/server/domains/identity/csrf'
import { isPasskeyEnabled } from '@kobato/server/domains/identity/passkey/gate'
import { resolveSessionCookie } from '@kobato/server/domains/identity/session-storage'
import { composeGuardedImplementer } from '@kobato/server/http/contract-implementation'
import {
  descriptorFor,
  DomainError,
  orpcErrorFromWire,
  orpcValidationIssues,
  toWireError,
} from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { getLogger } from '@kobato/server/infra/logger'
import {
  BucketRateLimiter,
  commentPostRateLimiter,
  rateLimitIpKey,
  notificationReplyRateLimiter,
  passThroughRateLimiter,
  readBucket,
  resourceRateLimiter,
} from '@kobato/server/infra/rate-limit'
import { ratelimit } from '@orpc/ratelimit'
import { ORPCError, os, TimeoutError, type AnyMiddleware } from '@orpc/server'
import { RPC_DEFAULT_ALLOW_METHODS } from '@orpc/server/standard'

const root = os.$context<HandlerContext>()

export const DEFAULT_RPC_TIMEOUT_MS = 30_000

export function kobatoRpcTimeoutMs(procedure: { '~orpc': { meta: Meta } }): number {
  return getKobatoMeta(procedure)?.requestTimeoutMs ?? DEFAULT_RPC_TIMEOUT_MS
}

export const kobatoTimeoutInterceptor: StandardHandlerInterceptor<HandlerContext> = async (options) => {
  try {
    return await options.next()
  } catch (error) {
    if (options.request.signal?.reason instanceof TimeoutError) {
      throw toLocalizedOrpcError(
        new DomainError('SERVICE_UNAVAILABLE', descriptorFor('error.api.timeout')),
        options.context,
      )
    }
    throw error
  }
}

export function isAllowedKobatoRpcMethod(method: string, procedure: { '~orpc': { meta: Meta } }): boolean {
  if (method === 'GET') {
    return httpMethodOfProcedure(procedure) === 'GET'
  }
  return RPC_DEFAULT_ALLOW_METHODS.some((allowed: string) => allowed === method)
}

function toLocalizedOrpcError(error: unknown, context: HandlerContext): unknown {
  if (error instanceof DomainError) {
    const wire = toWireError(error, createServerTranslator(context.localization.locale))
    if (wire.headers !== undefined) {
      new Headers(wire.headers).forEach((value, key) => {
        context.responseHeaders.append(key, value)
      })
    }
    return orpcErrorFromWire(wire)
  }
  if (error instanceof ORPCError && orpcValidationIssues(error) !== undefined) {
    return orpcErrorFromWire(toWireError(error, createServerTranslator(context.localization.locale)))
  }
  return error
}

export async function domainErrorBoundaryInterceptor<TOutput>(options: {
  context: HandlerContext
  next(): Promise<TOutput>
}): Promise<TOutput> {
  try {
    return await options.next()
  } catch (error) {
    throw toLocalizedOrpcError(error, options.context)
  }
}

const domainErrorGuard = root.middleware(async ({ context, next }) => {
  try {
    return await next({})
  } catch (error) {
    throw toLocalizedOrpcError(error, context)
  } finally {
    try {
      const cookie = await resolveSessionCookie(context.db, context.session, context.settings)
      if (cookie !== null) {
        context.responseHeaders.append('Set-Cookie', cookie)
      }
    } catch (cookieError) {
      getLogger('auth.session').warn('Failed to persist session cookie on RPC response', { error: cookieError })
    }
  }
})

function csrfHeaderValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0]
  }
  return value
}

export const kobatoCsrfInterceptor: StandardHandlerInterceptor<HandlerContext> = async (options) => {
  const meta = getKobatoMeta(options.procedure)
  if (meta?.csrfExempt !== true && meta?.publicRead !== true) {
    const pathname = options.request.url.split(/[?#]/, 1)[0]
    const settings = options.context.settings
    if (!isCsrfValidationSkipped(settings) && !isPathExempt(pathname, settings?.security?.csrf.exemptPaths)) {
      const token = csrfHeaderValue(options.request.headers[CSRF_HEADER])
      if (!validateCsrfToken(options.context.session, token)) {
        throw toLocalizedOrpcError(new DomainError('FORBIDDEN', descriptorFor('error.api.csrfFailed')), options.context)
      }
    }
  }
  return options.next()
}

function ensureViewer(context: HandlerContext): SessionUser {
  if (!context.viewer) {
    throw new DomainError('UNAUTHORIZED', descriptorFor('error.api.unauthorized'))
  }
  return context.viewer
}

const requireAuth = root.middleware(({ context, next }) => {
  const viewer = ensureViewer(context)
  return next({ context: { viewer } })
})

function requireRole(role: Role) {
  return root.middleware(({ context, next }) => {
    const viewer = ensureViewer(context)
    if (!hasAtLeast(viewer.role, role)) {
      throw new DomainError('FORBIDDEN', descriptorFor('error.api.insufficientPermissions'))
    }
    return next({ context: { viewer } })
  })
}

function rateLimitMiddleware(messageKey: UiMessageId, options: RateLimitMiddlewareOptions<HandlerContext, unknown>) {
  const check = root.middleware(ratelimit<HandlerContext, unknown>(options))
  return root.middleware(async (opts, input, done) => {
    try {
      return await check(opts, input, done)
    } catch (error) {
      if (error instanceof ORPCError && error.code === 'TOO_MANY_REQUESTS' && !('descriptor' in (error.data ?? {}))) {
        throw toLocalizedOrpcError(new DomainError('TOO_MANY_REQUESTS', descriptorFor(messageKey)), opts.context)
      }
      throw error
    }
  })
}

export const resourceRateLimit = rateLimitMiddleware('error.api.rateLimited', {
  limiter: resourceRateLimiter,
  key: ({ context }) => rateLimitIpKey(context.clientAddress),
})

export function rateLimitByIp(key: string, bucketOrName: RateLimitBucket | keyof RateLimitSettings) {
  const limiter = new BucketRateLimiter(key, () =>
    typeof bucketOrName === 'string' ? readBucket(bucketOrName) : bucketOrName,
  )
  return rateLimitMiddleware('error.api.rateLimited', {
    limiter,
    key: ({ context }) => rateLimitIpKey(context.clientAddress),
  })
}

export const commentPostRateLimit = rateLimitMiddleware('error.api.rateLimited', {
  limiter: ({ context }) => (context.viewer?.role === 'admin' ? passThroughRateLimiter : commentPostRateLimiter),
  key: ({ context }) => rateLimitIpKey(context.clientAddress),
})

export const notificationReplyRateLimit = rateLimitMiddleware('error.api.replyRateLimited', {
  limiter: ({ context }) => (context.viewer?.role === 'admin' ? passThroughRateLimiter : notificationReplyRateLimiter),
  key: ({ context }) => context.viewer!.id,
})

export const passkeyGuard = root.middleware(({ context, next }) => {
  if (!isPasskeyEnabled(context.settings)) {
    throw new DomainError('BAD_REQUEST', descriptorFor('error.api.passkeyDisabled'))
  }
  return next({})
})

interface CommentTokenCookieJar {
  cookie: CommentTokenCookie
  refreshed?: CommentTokenCookie
}

export const commentTokenCookie = root.middleware(async ({ context, next }) => {
  const jar: CommentTokenCookieJar = {
    cookie: parseCommentTokensCookie(context.requestFacts.cookie),
  }
  try {
    return await next({ context: { ...context, commentTokens: jar } })
  } finally {
    if (jar.refreshed !== undefined) {
      context.responseHeaders.append('Set-Cookie', serializeCommentTokensCookie(jar.refreshed))
    }
  }
})

const AUTH_GUARD_CHAINS = {
  public: [domainErrorGuard],
  authenticated: [domainErrorGuard, requireAuth],
  author: [domainErrorGuard, requireRole('author')],
  admin: [domainErrorGuard, requireRole('admin')],
} satisfies Record<RpcProcedureAccess, readonly AnyMiddleware[]>

export function implementForAccess<T extends RouterContract, TAccess extends RpcProcedureAccess>(
  contract: T,
  defaultAccess: TAccess,
): ContractImplementer<T, HandlerContext, TAccess extends 'public' ? HandlerContext : AuthedHandlerContext> {
  type Injected = TAccess extends 'public' ? HandlerContext : AuthedHandlerContext
  return composeGuardedImplementer<T, HandlerContext, Injected>(contract, AUTH_GUARD_CHAINS, defaultAccess)
}

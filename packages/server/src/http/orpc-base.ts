import type { ErrorMessageDescriptor, ErrorMessageParams } from '@kobato/api/contracts/primitives'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { RateLimitBucket, RateLimitSettings } from '@kobato/api/floor/settings/types'
import type { RpcProcedureAccess } from '@kobato/api/rpc/define-procedure'
import type { SessionUser } from '@kobato/server/domains/auth/session-storage'
import type { CommentTokenCookie } from '@kobato/server/domains/comments/comment-token'
import type { ContractImplementer } from '@kobato/server/http/contract-implementation'
import type { AuthedHandlerContext, HandlerContext } from '@kobato/server/http/request-context'
import type { Meta, RouterContract } from '@orpc/contract'
import type { RateLimitMiddlewareOptions } from '@orpc/ratelimit'
import type { StandardHandlerInterceptor } from '@orpc/server/standard'

import { hasAtLeast, type Role } from '@kobato/api/floor/auth/roles'
import { getKobatoMeta, httpMethodOfProcedure } from '@kobato/api/rpc/define-procedure'
import { CSRF_HEADER, isCsrfValidationSkipped, isPathExempt, validateCsrfToken } from '@kobato/server/domains/auth/csrf'
import { isPasskeyEnabled } from '@kobato/server/domains/auth/passkey/gate'
import { parseCommentTokensCookie, serializeCommentTokensCookie } from '@kobato/server/domains/comments/comment-token'
import { composeGuardedImplementer } from '@kobato/server/http/contract-implementation'
import {
  ActionFailure,
  descriptorFor,
  descriptorWireError,
  DomainError,
  isKnownError,
  orpcErrorFromWire,
  orpcValidationIssues,
  toWireError,
} from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import {
  BucketRateLimiter,
  commentPostRateLimiter,
  notificationReplyRateLimiter,
  passThroughRateLimiter,
  rateLimitIpKey,
  readBucket,
  resourceRateLimiter,
} from '@kobato/server/infra/rate-limit'
import { ratelimit } from '@orpc/ratelimit'
import { COMMON_ERROR_STATUSES, ORPCError, os, TimeoutError, type AnyMiddleware } from '@orpc/server'
import { RPC_DEFAULT_ALLOW_METHODS } from '@orpc/server/standard'

const root = os.$context<HandlerContext>()

export type OrpcErrorCode = keyof typeof COMMON_ERROR_STATUSES

export const DEFAULT_RPC_TIMEOUT_MS = 30_000

export function kobatoRpcTimeoutMs(procedure: { '~orpc': { meta: Meta } }): number {
  return getKobatoMeta(procedure)?.requestTimeoutMs ?? DEFAULT_RPC_TIMEOUT_MS
}

export const kobatoTimeoutInterceptor: StandardHandlerInterceptor<HandlerContext> = async (options) => {
  try {
    return await options.next()
  } catch (error) {
    if (options.request.signal?.reason instanceof TimeoutError) {
      throw localizedOrpcError(options.context, 'SERVICE_UNAVAILABLE', 'error.api.timeout')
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

export function localizedOrpcError(
  context: HandlerContext,
  code: OrpcErrorCode,
  messageKey: UiMessageId,
  params?: ErrorMessageParams,
): ORPCError<OrpcErrorCode, unknown> {
  return localizedOrpcErrorDescriptor(context, code, descriptorFor(messageKey, params))
}

export function localizedOrpcErrorDescriptor(
  context: HandlerContext,
  code: OrpcErrorCode,
  descriptor: ErrorMessageDescriptor,
): ORPCError<OrpcErrorCode, unknown> {
  const translator = createServerTranslator(context.localization.locale)
  return orpcErrorFromWire(descriptorWireError(COMMON_ERROR_STATUSES[code], code, descriptor, translator))
}

const domainErrorGuard = root.middleware(async ({ context, next }) => {
  try {
    return await next({})
  } catch (error) {
    if (error instanceof DomainError || error instanceof ActionFailure) {
      const wire = toWireError(error, createServerTranslator(context.localization.locale))
      if (wire.headers !== undefined) {
        new Headers(wire.headers).forEach((value, key) => {
          context.responseHeaders.append(key, value)
        })
      }
      throw orpcErrorFromWire(wire)
    }
    throw error
  }
})

export async function orpcInputValidationInterceptor<TOutput>(options: {
  context: HandlerContext
  next(): Promise<TOutput>
}): Promise<TOutput> {
  try {
    return await options.next()
  } catch (error) {
    if (!isKnownError(error) || !(error instanceof ORPCError)) {
      throw error
    }
    if (orpcValidationIssues(error) === undefined) {
      throw error
    }
    throw orpcErrorFromWire(toWireError(error, createServerTranslator(options.context.localization.locale)))
  }
}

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
    if (!isCsrfValidationSkipped() && !isPathExempt(pathname)) {
      const token = csrfHeaderValue(options.request.headers[CSRF_HEADER])
      if (!validateCsrfToken(options.context.session, token)) {
        throw localizedOrpcError(options.context, 'FORBIDDEN', 'error.api.csrfFailed')
      }
    }
  }
  return options.next()
}

function ensureViewer(context: HandlerContext): SessionUser {
  if (!context.viewer) {
    throw localizedOrpcError(context, 'UNAUTHORIZED', 'error.api.unauthorized')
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
      throw localizedOrpcError(context, 'FORBIDDEN', 'error.api.insufficientPermissions')
    }
    return next({ context: { viewer } })
  })
}

function rateLimited(messageKey: UiMessageId) {
  return (_result: unknown, { context }: { context: HandlerContext }) =>
    localizedOrpcError(context, 'TOO_MANY_REQUESTS', messageKey)
}

function rateLimitMiddleware(options: RateLimitMiddlewareOptions<HandlerContext, unknown>) {
  return root.middleware(ratelimit<HandlerContext, unknown>(options))
}

export const resourceRateLimit = rateLimitMiddleware({
  limiter: resourceRateLimiter,
  key: ({ context }) => `resource:${rateLimitIpKey(context.clientAddress)}`,
  error: rateLimited('error.api.rateLimited'),
})

export function rateLimitByIp(key: string, bucketOrName: RateLimitBucket | keyof RateLimitSettings) {
  const limiter = new BucketRateLimiter(() =>
    typeof bucketOrName === 'string' ? readBucket(bucketOrName) : bucketOrName,
  )
  return rateLimitMiddleware({
    limiter,
    key: ({ context }) => `${key}:${rateLimitIpKey(context.clientAddress)}`,
    error: rateLimited('error.api.rateLimited'),
  })
}

export const commentPostRateLimit = rateLimitMiddleware({
  limiter: ({ context }) => (context.viewer?.role === 'admin' ? passThroughRateLimiter : commentPostRateLimiter),
  key: ({ context }) => `comment-post:${rateLimitIpKey(context.clientAddress)}`,
  error: rateLimited('error.api.rateLimited'),
})

export const notificationReplyRateLimit = rateLimitMiddleware({
  limiter: ({ context }) => (context.viewer?.role === 'admin' ? passThroughRateLimiter : notificationReplyRateLimiter),
  key: ({ context }) => `notification-reply:${context.viewer!.id}`,
  error: rateLimited('error.api.replyRateLimited'),
})

export const passkeyGuard = root.middleware(({ next }) => {
  if (!isPasskeyEnabled()) {
    throw new DomainError('BAD_REQUEST', descriptorFor('error.api.passkeyDisabled'))
  }
  return next({})
})

export interface CommentTokenCookieJar {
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
  authenticated: [requireAuth, domainErrorGuard],
  author: [requireRole('author'), domainErrorGuard],
  admin: [requireRole('admin'), domainErrorGuard],
} satisfies Record<RpcProcedureAccess, readonly AnyMiddleware[]>

export function implementForAccess<T extends RouterContract, TAccess extends RpcProcedureAccess>(
  contract: T,
  defaultAccess: TAccess,
): ContractImplementer<T, HandlerContext, TAccess extends 'public' ? HandlerContext : AuthedHandlerContext> {
  type Injected = TAccess extends 'public' ? HandlerContext : AuthedHandlerContext
  return composeGuardedImplementer<T, HandlerContext, Injected>(contract, AUTH_GUARD_CHAINS, defaultAccess)
}

export function implementPublic<T extends RouterContract>(
  contract: T,
): ContractImplementer<T, HandlerContext, HandlerContext> {
  return implementForAccess(contract, 'public')
}

export function implementAuthed<T extends RouterContract>(
  contract: T,
): ContractImplementer<T, HandlerContext, AuthedHandlerContext> {
  return implementForAccess(contract, 'authenticated')
}

export function implementAuthor<T extends RouterContract>(
  contract: T,
): ContractImplementer<T, HandlerContext, AuthedHandlerContext> {
  return implementForAccess(contract, 'author')
}

export function implementAdmin<T extends RouterContract>(
  contract: T,
): ContractImplementer<T, HandlerContext, AuthedHandlerContext> {
  return implementForAccess(contract, 'admin')
}

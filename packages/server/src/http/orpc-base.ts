import type { ErrorMessageDescriptor, ErrorMessageParams } from '@kobato/api/contracts/primitives'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { BlogSettingsBundle, RateLimitBucket, RateLimitSettings } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession, SessionUser } from '@kobato/server/domains/auth/session-storage'
import type { CommentTokenCookie } from '@kobato/server/domains/comments/services/comment-token'
import type { AppLocalization } from '@kobato/server/floor/settings/app-localization'
import type { RequestFacts } from '@kobato/server/infra/http/request-facts'
import type { Meta, RouterContract } from '@orpc/contract'
import type { RateLimitMiddlewareOptions } from '@orpc/ratelimit'
import type { StandardHandlerInterceptor } from '@orpc/server/standard'
import type { z } from 'zod'

import { hasAtLeast, type Role } from '@kobato/api/floor/auth/roles'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { getKobatoMeta, getProcedureRoute } from '@kobato/api/rpc/define-procedure'
import { CSRF_HEADER, isCsrfValidationSkipped, isPathExempt, validateCsrfToken } from '@kobato/server/domains/auth/csrf'
import { isPasskeyEnabled } from '@kobato/server/domains/auth/passkey/gate'
import {
  parseCommentTokensCookie,
  serializeCommentTokensCookie,
} from '@kobato/server/domains/comments/services/comment-token'
import { contractImplementer, type ContractImplementer } from '@kobato/server/http/contract-implementation'
import {
  apiErrorData,
  codeForStatus,
  summarizeApiError,
  translateApiError,
  translateDomainError,
} from '@kobato/server/http/translate-domain-error'
import { descriptorFor, zodIssuesToWire } from '@kobato/server/infra/http/error-descriptor'
import { ActionFailure, DomainError, ErrorMessages } from '@kobato/server/infra/http/errors'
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
import { COMMON_ERROR_STATUSES, ORPCError, os, TimeoutError, ValidationError } from '@orpc/server'
import { RPC_DEFAULT_ALLOW_METHODS } from '@orpc/server/standard'

export interface HandlerContext {
  request: Request
  requestFacts: RequestFacts
  session: BlogSession
  viewer: SessionUser | null
  clientAddress: string
  responseHeaders: Headers
  markSessionDirty(): void
  db: Database
  settings: BlogSettingsBundle | null
  localization: AppLocalization
}

export interface AuthedHandlerContext extends Omit<HandlerContext, 'viewer'> {
  viewer: SessionUser
}

const root = os.$context<HandlerContext>()

export type OrpcErrorCode = keyof typeof COMMON_ERROR_STATUSES

export const DEFAULT_RPC_TIMEOUT_MS = 30_000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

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
    return getProcedureRoute(procedure)?.method === 'GET'
  }
  return RPC_DEFAULT_ALLOW_METHODS.includes(unsafeCast(method))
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
  return new ORPCError(code, {
    message: translator.format(descriptor.messageKey, descriptor.params),
    data: { descriptor },
  })
}

const domainErrorGuard = root.middleware(async ({ context, next }) => {
  try {
    return await next({})
  } catch (error) {
    if (error instanceof DomainError || error instanceof ActionFailure) {
      const translator = createServerTranslator(context.localization.locale)
      const translated = translateDomainError(error, translator)
      if (translated.headers) {
        new Headers(translated.headers).forEach((value, key) => {
          context.responseHeaders.append(key, value)
        })
      }
      throw new ORPCError(error instanceof DomainError ? error.code : codeForStatus(translated.status), {
        message: summarizeApiError(translated, translator),
        data: apiErrorData(translated),
      })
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
    if (!(error instanceof ORPCError) || !(error.cause instanceof ValidationError)) {
      throw error
    }
    const data: unknown = error.data
    const rawIssues: unknown = isRecord(data) ? data.issues : data
    if (!Array.isArray(rawIssues)) {
      throw error
    }
    const issues = unsafeCast<readonly z.core.$ZodIssue[]>(rawIssues)
    const translator = createServerTranslator(options.context.localization.locale)
    const translated = translateApiError(
      {
        status: 400,
        code: 'BAD_REQUEST',
        message: ErrorMessages.INVALID_INPUT,
        issues: zodIssuesToWire(issues, translator),
      },
      translator,
    )
    throw new ORPCError('BAD_REQUEST', {
      message: summarizeApiError(translated, translator),
      data: apiErrorData(translated),
    })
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
  return next({
    context: {
      ...context,
      viewer,
    } satisfies AuthedHandlerContext,
  })
})

function requireRole(role: Role) {
  return root.middleware(({ context, next }) => {
    const viewer = ensureViewer(context)
    if (!hasAtLeast(viewer.role, role)) {
      throw localizedOrpcError(context, 'FORBIDDEN', 'error.api.insufficientPermissions')
    }
    return next({
      context: {
        ...context,
        viewer,
      } satisfies AuthedHandlerContext,
    })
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
    key: ({ context }) => `${key}:${context.clientAddress}`,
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

export function implementPublic<T extends RouterContract>(
  contract: T,
): ContractImplementer<T, HandlerContext, HandlerContext> {
  return contractImplementer<T, HandlerContext, HandlerContext>(contract, [domainErrorGuard])
}

export function implementAuthed<T extends RouterContract>(
  contract: T,
): ContractImplementer<T, HandlerContext, AuthedHandlerContext> {
  return contractImplementer<T, HandlerContext, AuthedHandlerContext>(contract, [requireAuth, domainErrorGuard])
}

export function implementAuthor<T extends RouterContract>(
  contract: T,
): ContractImplementer<T, HandlerContext, AuthedHandlerContext> {
  return contractImplementer<T, HandlerContext, AuthedHandlerContext>(contract, [
    requireRole('author'),
    domainErrorGuard,
  ])
}

export function implementAdmin<T extends RouterContract>(
  contract: T,
): ContractImplementer<T, HandlerContext, AuthedHandlerContext> {
  return contractImplementer<T, HandlerContext, AuthedHandlerContext>(contract, [
    requireRole('admin'),
    domainErrorGuard,
  ])
}

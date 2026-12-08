import type { ErrorMessageDescriptor, ErrorMessageParams } from '@kobato/api/contracts/primitives'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { Env } from '@kobato/server/http/hono-env'
import type { RequestContext } from '@kobato/server/http/request-context'
import type { ServerTranslator } from '@kobato/server/infra/i18n'
import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { recoverLeakedResponse } from '@kobato/server/http/leaked-response'
import { isTusPath, withTusResponseHeaders } from '@kobato/server/http/middlewares/tus-response'
import {
  codeForStatus,
  descriptorFor,
  descriptorWireError,
  isKnownError,
  toWireError,
  type WireError,
} from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { getLogger } from '@kobato/server/infra/logger'
import { HTTPException } from 'hono/http-exception'

const log = getLogger('http.error')

type HttpStatus = 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 500

function requestTranslator(c: Context<Env>): ServerTranslator {
  const rc = c.var.requestContext as Partial<RequestContext> | undefined
  return createServerTranslator(rc?.localization?.locale ?? DEFAULT_LOCALE)
}

function respond(c: Context<Env>, wire: WireError): Response {
  c.header('X-Request-Id', c.var.requestId)
  if (wire.headers !== undefined) {
    new Headers(wire.headers).forEach((value, key) => {
      c.header(key, value, { append: true })
    })
  }
  return c.json(
    {
      error: {
        code: wire.code,
        message: wire.message,
        descriptor: wire.descriptor,
        ...(wire.issues === undefined ? {} : { issues: wire.issues }),
      },
    },
    unsafeCast<HttpStatus>(wire.status),
  )
}

export class LocalizedHttpException extends HTTPException {
  readonly descriptor: ErrorMessageDescriptor

  constructor(status: ContentfulStatusCode, descriptor: ErrorMessageDescriptor) {
    super(status, { message: descriptor.fallbackMessage })
    this.descriptor = descriptor
  }
}

export function localizedHttpException(status: ContentfulStatusCode, messageKey: UiMessageId): LocalizedHttpException {
  return new LocalizedHttpException(status, descriptorFor(messageKey))
}

export function errorJsonResponse(
  c: Context<Env>,
  status: number,
  messageKey: UiMessageId,
  params?: ErrorMessageParams,
): Response {
  const wire = descriptorWireError(
    status,
    codeForStatus(status),
    descriptorFor(messageKey, params),
    requestTranslator(c),
  )
  return respond(c, wire)
}

function withTusProtocolHeaders(c: Context<Env>, response: Response): Response {
  if (!isTusPath(c.req.path)) {
    return response
  }
  return withTusResponseHeaders(response, c.req.method)
}

export function onErrorHandler(err: Error, c: Context<Env>): Response {
  const leaked = recoverLeakedResponse(err, c)
  if (leaked !== undefined) {
    return withTusProtocolHeaders(c, leaked)
  }
  if (!isKnownError(err)) {
    log.error('unexpected', { requestId: c.var.requestId, error: err })
  }
  return withTusProtocolHeaders(c, respond(c, toWireError(err, requestTranslator(c))))
}

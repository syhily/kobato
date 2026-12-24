import type { ErrorMessageDescriptor, ErrorMessageParams } from '@kobato/api/contracts/primitives'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

import { DEFAULT_LOCALE } from '@kobato/api/floor/i18n/locales'
import { HTTPException } from 'hono/http-exception'

import type { ServerTranslator } from '../infra/i18n'
import type { Env } from './hono-env'
import type { RequestContext } from './request-context'

import {
  codeForStatus,
  descriptorFor,
  descriptorWireError,
  isKnownError,
  toWireError,
  type WireError,
} from '../infra/http/errors'
import { createServerTranslator } from '../infra/i18n'
import { getLogger } from '../infra/logger'
import { recoverLeakedResponse } from './leaked-response'
import { isTusPath, withTusResponseHeaders } from './middlewares/tus-response'

const log = getLogger('http.error')

function httpStatusOf(status: number): ContentfulStatusCode {
  switch (status) {
    case 400:
    case 401:
    case 403:
    case 404:
    case 405:
    case 409:
    case 413:
    case 415:
    case 422:
    case 429:
    case 500:
    case 502:
    case 503:
    case 504:
      return status
    default:
      return status >= 500 ? 500 : 400
  }
}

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
    httpStatusOf(wire.status),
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

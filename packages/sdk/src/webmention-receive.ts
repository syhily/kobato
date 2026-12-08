import type { KobatoHonoOptions } from '@kobato/sdk/options'
import type { BlankEnv, MiddlewareHandler } from 'hono/types'

import { commonErrorStatus } from '@kobato/api/client/rpc-serialization'
import { createRelayClient, readCappedBody } from '@kobato/sdk/relay-shared'
import { ORPCError, ResponseError } from '@orpc/client'
import { defineMiddleware } from 'hono/handler'

type WebmentionOptions = Pick<KobatoHonoOptions, 'kobatoRpcUrl' | 'trustedProxies' | 'getLogger'>

const MAX_FORM_BODY_BYTES = 16 * 1024

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function jsonAnswer(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function translatedError(error: unknown): Response {
  if (!(error instanceof ORPCError)) {
    return new Response('Bad Gateway', { status: 502 })
  }
  const code = typeof error.code === 'string' ? error.code : 'UNKNOWN'
  const message = typeof error.message === 'string' ? error.message : 'Request failed'
  const wireStatus =
    error.cause instanceof ResponseError && typeof error.cause.response.status === 'number'
      ? error.cause.response.status
      : 500
  const status = commonErrorStatus(code) ?? wireStatus
  const errorBody: Record<string, unknown> = { code, message }
  const data: unknown = error.data
  if (isRecord(data) && 'descriptor' in data) {
    errorBody.descriptor = data.descriptor
    if ('issues' in data) {
      errorBody.issues = data.issues
    }
  }
  return jsonAnswer({ error: errorBody }, status)
}

export function createWebmentionReceive<E extends BlankEnv = BlankEnv>(
  options: WebmentionOptions,
): MiddlewareHandler<E> {
  const log = options.getLogger('webmention.receive')
  return defineMiddleware<E>(async (c, next) => {
    if (c.req.method !== 'POST' || c.req.path !== '/webmention') {
      return next()
    }

    const declared = Number(c.req.header('content-length') ?? Number.NaN)
    if (Number.isFinite(declared) && declared > MAX_FORM_BODY_BYTES) {
      return jsonAnswer({ error: { message: 'Payload too large' } }, 413)
    }

    const { body, oversized } = await readCappedBody(c.req.raw, MAX_FORM_BODY_BYTES)
    if (oversized) {
      return jsonAnswer({ error: { message: 'Payload too large' } }, 413)
    }

    const form = new URLSearchParams(body)
    try {
      const answer = await createRelayClient(c, options).public.webmentions.receive({
        source: form.get('source') ?? '',
        target: form.get('target') ?? '',
      })
      if (answer.kind === 'accepted') {
        return jsonAnswer({ status: 'pending' }, 202)
      }
      return jsonAnswer({ error: { message: answer.message } }, answer.kind === 'invalid' ? 400 : 410)
    } catch (error) {
      if (error instanceof ORPCError) {
        return translatedError(error)
      }
      log.error('kobato unreachable for the webmention receive', {
        error: error instanceof Error ? error.message : String(error),
      })
      return new Response('Bad Gateway', { status: 502 })
    }
  })
}

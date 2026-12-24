import type { ClientContext, StandardHeaders, StandardLazyResponse } from '@orpc/client'
import type { StandardLinkPlugin } from '@orpc/client/standard'
import type { RouterContractClient } from '@orpc/contract'

import { createKobatoClient, type KobatoFetch, type KobatoRpcUrl } from '@kobato/api/client/create-client'
import { DEFAULT_REQUEST_TIMEOUT_MS, requestTimeoutMsForProcedure } from '@kobato/api/client/request-timeout'
import {
  type KobatoResourceStream,
  RESOURCE_STREAM_HEADER,
  resourceStreamKey,
} from '@kobato/api/client/resource-stream'
import { apiContract } from '@kobato/api/contract'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { httpMethodOfProcedure } from '@kobato/api/rpc/define-procedure'
import { TimeoutLinkPlugin } from '@orpc/client/plugins'
import { ProcedureContract } from '@orpc/contract'
import z from 'zod'

export interface KobatoServerClientOptions {
  url: KobatoRpcUrl
  request: Request
  clientAddress?: string
  analyticsEventId?: string
  requestTimeoutMs?: number
  retryAfterWaitBudgetMs?: number
  fetch?: KobatoFetch
}

export interface KobatoServerClient {
  client: RouterContractClient<typeof apiContract>
  responseHeaders: Headers
  takeResourceStream: (procedure: string) => KobatoResourceStream | null
}

// oxlint-disable-next-line zod/no-dynamic-schema-value -- Headers is a platform global, not an import
const callHeadersSchema = z.object({ responseHeaders: z.instanceof(Headers).optional() })

const FORWARDED_HEADER_NAMES = new Set([
  'cookie',
  'user-agent',
  'accept-language',
  'referer',
  'if-none-match',
  'purpose',
  'sec-purpose',
  'traceparent',
  'tracestate',
  'sec-ch-ua',
])

const FORWARDED_HEADER_PREFIX = 'sec-ch-ua-'

const CAPTURED_HEADER_DENYLIST = new Set(['set-cookie', 'content-encoding', 'content-length', RESOURCE_STREAM_HEADER])

export const ANALYTICS_EVENT_HEADER = 'x-kobato-analytics-event'
const DEFAULT_RETRY_AFTER_WAIT_BUDGET_MS = 5_000

const RETRYABLE_READ_PATHS: ReadonlySet<string> = collectRetryableReadPaths(apiContract)

function collectRetryableReadPaths(contract: Record<string, unknown>): ReadonlySet<string> {
  const paths = new Set<string>()
  const walk = (tree: Record<string, unknown>, prefix: string[]): void => {
    for (const [key, node] of Object.entries(tree)) {
      const path = [...prefix, key]
      if (node instanceof ProcedureContract) {
        if (httpMethodOfProcedure(node) === 'GET') {
          paths.add(path.join('.'))
        }
      } else if (isRecord(node)) {
        walk(node, path)
      }
    }
  }
  walk(contract, [])
  return paths
}

function isRetryableReadProcedure(path: readonly string[]): boolean {
  return RETRYABLE_READ_PATHS.has(path.join('.'))
}

function parseRetryAfterMs(headers: StandardHeaders): number | undefined {
  const raw = headers['retry-after']
  const value = Array.isArray(raw) ? raw[0]?.trim() : raw?.trim()
  if (!value) {
    return undefined
  }
  const seconds = Number(value)
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000)
  }
  const date = Date.parse(value)
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now())
}

function discardResponseBody(response: StandardLazyResponse, reason: string): void {
  void response
    .resolveBody('octet-stream')
    .then((body) => {
      if (body instanceof ReadableStream) {
        return body.cancel(reason)
      }
      return undefined
    })
    .catch(() => undefined)
}

function sleepWithSignal(ms: number, signal: AbortSignal | undefined): Promise<boolean> {
  if (signal?.aborted) {
    return Promise.resolve(false)
  }
  return new Promise((resolve) => {
    const finish = (completed: boolean) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      resolve(completed)
    }
    const onAbort = () => finish(false)
    const timer = setTimeout(() => finish(true), ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function createReadRetryAfterPlugin(
  waitBudgetMs: number,
  inboundSignal: AbortSignal,
  onSettledResponse: (headers: StandardHeaders) => void,
): StandardLinkPlugin<ClientContext> {
  return {
    name: '~kobato-retry-after',
    init(options) {
      const settle = (response: StandardLazyResponse): StandardLazyResponse => {
        onSettledResponse(response.headers)
        return response
      }
      return {
        ...options,
        transportInterceptors: [
          async (interceptorOptions) => {
            const signal = composeSignals(inboundSignal, interceptorOptions.signal)
            const deadline = Date.now() + Math.max(0, waitBudgetMs)
            let attempt = 0
            for (;;) {
              attempt += 1
              const response = await interceptorOptions.next()
              if (attempt >= 2 || (response.status !== 429 && response.status !== 503)) {
                return settle(response)
              }
              if (
                waitBudgetMs <= 0 ||
                !isRetryableReadProcedure(interceptorOptions.path) ||
                signal?.aborted ||
                response.headers[RESOURCE_STREAM_HEADER] !== undefined
              ) {
                return settle(response)
              }
              const retryAfterMs = parseRetryAfterMs(response.headers)
              if (retryAfterMs === undefined || Date.now() + retryAfterMs > deadline) {
                return settle(response)
              }
              discardResponseBody(response, 'retrying read after Retry-After')
              const completed = await sleepWithSignal(retryAfterMs, signal)
              if (!completed || signal?.aborted) {
                throw signal?.reason ?? new DOMException('The operation was aborted.', 'AbortError')
              }
            }
          },
          ...(options.transportInterceptors ?? []),
        ],
      }
    },
  }
}

function forwardedHeaders(
  request: Request,
  clientAddress: string | undefined,
  analyticsEventId: string | undefined,
): Record<string, string> {
  const headers: Record<string, string> = {}
  request.headers.forEach((value, name) => {
    if (FORWARDED_HEADER_NAMES.has(name) || name.startsWith(FORWARDED_HEADER_PREFIX)) {
      headers[name] = value
    }
  })
  if (clientAddress !== undefined) {
    headers['x-forwarded-for'] = clientAddress
  }
  if (analyticsEventId !== undefined) {
    headers[ANALYTICS_EVENT_HEADER] = analyticsEventId
  }
  return headers
}

function composeSignals(inbound: AbortSignal, perCall: AbortSignal | undefined): AbortSignal {
  return perCall === undefined ? inbound : AbortSignal.any([inbound, perCall])
}

function capturedStreamHeaders(response: Headers): Headers {
  const headers = new Headers()
  response.forEach((value, name) => {
    if (!CAPTURED_HEADER_DENYLIST.has(name.toLowerCase())) {
      headers.append(name, value)
    }
  })
  return headers
}

export function createKobatoServerClient(options: KobatoServerClientOptions): KobatoServerClient {
  const responseHeaders = new Headers()
  const resourceStreams = new Map<string, KobatoResourceStream[]>()
  const requestHeaders = forwardedHeaders(options.request, options.clientAddress, options.analyticsEventId)
  const requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS
  const retryAfterWaitBudgetMs = options.retryAfterWaitBudgetMs ?? DEFAULT_RETRY_AFTER_WAIT_BUDGET_MS
  const client = createKobatoClient({
    url: options.url,
    plugins: [
      createReadRetryAfterPlugin(retryAfterWaitBudgetMs, options.request.signal, (headers) => {
        const cookies = headers['set-cookie']
        const values = Array.isArray(cookies) ? cookies : cookies === undefined ? [] : [cookies]
        for (const cookie of values) {
          responseHeaders.append('Set-Cookie', cookie)
        }
      }),
      new TimeoutLinkPlugin({ timeout: ({ path }) => requestTimeoutMsForProcedure(path, requestTimeoutMs) }),
    ],
    fetch: async (requestUrl, init, fetchOptions, path) => {
      const initWithSignal = Object.assign({}, init, {
        signal: composeSignals(options.request.signal, fetchOptions.signal),
      })
      const response =
        options.fetch !== undefined
          ? await options.fetch(requestUrl, initWithSignal, fetchOptions, path)
          : await globalThis.fetch(requestUrl, initWithSignal)
      if (response.headers.has(RESOURCE_STREAM_HEADER)) {
        const key = resourceStreamKey(path)
        const declared = Number.parseInt(response.headers.get(RESOURCE_STREAM_HEADER) ?? '', 10)
        const stream: KobatoResourceStream = {
          status: Number.isInteger(declared) && declared >= 200 && declared <= 599 ? declared : response.status,
          headers: capturedStreamHeaders(response.headers),
          body: response.body ?? new ReadableStream<Uint8Array>({ start: (controller) => controller.close() }),
        }
        const queue = resourceStreams.get(key)
        if (queue === undefined) {
          resourceStreams.set(key, [stream])
        } else {
          queue.push(stream)
        }
        return new Response(null, { status: 200, headers: { 'content-type': 'application/json' } })
      }
      const headersCollector = callHeadersSchema.safeParse(fetchOptions.context)
      if (headersCollector.success && headersCollector.data.responseHeaders !== undefined) {
        const etag = response.headers.get('etag')
        if (etag !== null) {
          headersCollector.data.responseHeaders.set('ETag', etag)
        }
      }
      return response
    },
    getHeaders: () => requestHeaders,
  })
  return {
    client,
    responseHeaders,
    takeResourceStream: (procedure) => {
      const queue = resourceStreams.get(procedure)
      if (queue === undefined) {
        return null
      }
      const captured = queue.shift()
      if (captured === undefined) {
        return null
      }
      if (queue.length === 0) {
        resourceStreams.delete(procedure)
      }
      return captured
    },
  }
}

import type { HandlerContext } from '@kobato/server/http/orpc-base'
import type {
  StandardHandlerHandleResult,
  StandardHandlerOptions,
  StandardHandlerPlugin,
  StandardHandlerRoutingInterceptor,
  StandardHandlerRoutingInterceptorOptions,
} from '@orpc/server/standard'

import { BACKUP_FILE_MAX_BYTES } from '@kobato/api/contracts/account/setup'
import { TUS_VERSION, UPLOAD_CHUNK_SIZE_HEADER } from '@kobato/api/contracts/primitives'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { matchesTusBase } from '@kobato/server/http/middlewares/tus-response'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('tus.plugin')

const TUS_ID_PATTERN = /^[A-Za-z0-9-]{36}$/
const TUS_CONTENT_TYPE = 'application/offset+octet-stream'
const TUS_OFFSET_PATTERN = /^\d+$/

export const tusRequestBodySymbol = Symbol('kobato.tusRequestBody')

export function tusRequestBody(context: HandlerContext): ReadableStream<Uint8Array> | undefined {
  const body = unsafeCast<{ [tusRequestBodySymbol]?: unknown }>(context)[tusRequestBodySymbol]
  return body instanceof ReadableStream ? unsafeCast<ReadableStream<Uint8Array>>(body) : undefined
}

export interface TusUploadMount {
  basePath: `/${string}`
  procedures: { append: `/${string}`; status: `/${string}`; terminate: `/${string}` }
}

type TusRoutingOptions = StandardHandlerRoutingInterceptorOptions<HandlerContext>
type TusRoutingRequest = TusRoutingOptions['request']

function requestHeader(request: TusRoutingRequest, name: string): string | undefined {
  const wanted = name.toLowerCase()
  for (const key of Object.keys(request.headers)) {
    if (key.toLowerCase() !== wanted) {
      continue
    }
    const value = request.headers[key]
    if (Array.isArray(value)) {
      return value[0]
    }
    return value
  }
  return undefined
}

function requestHeaderOf(request: TusRoutingRequest, name: string): string {
  return requestHeader(request, name) ?? ''
}

function tusAnswer(status: number, headers: Record<string, string>): StandardHandlerHandleResult {
  return { matched: true, response: { status, headers, body: undefined } }
}

function tusPreconditionFailed(): StandardHandlerHandleResult {
  return tusAnswer(412, { 'tus-version': TUS_VERSION, 'tus-resumable': TUS_VERSION })
}

function tusRejection(status: number): StandardHandlerHandleResult {
  return tusAnswer(status, { 'tus-resumable': TUS_VERSION })
}

function tusErrorOf(result: Extract<StandardHandlerHandleResult, { matched: true }>): StandardHandlerHandleResult {
  return {
    matched: true,
    response: {
      status: result.response.status,
      headers: { ...result.response.headers, 'tus-resumable': TUS_VERSION },
      body: result.response.body,
    },
  }
}

function tusOutput(result: Extract<StandardHandlerHandleResult, { matched: true }>): unknown {
  return unsafeCast<{ json: unknown }>(result.response.body).json
}

export class TusUploadHandlerPlugin implements StandardHandlerPlugin<HandlerContext> {
  readonly name = '~tus-upload'

  constructor(private readonly mounts: readonly TusUploadMount[]) {}

  init(options: StandardHandlerOptions<HandlerContext>): StandardHandlerOptions<HandlerContext> {
    return { ...options, routingInterceptors: [this.routing, ...(options.routingInterceptors ?? [])] }
  }

  private mountOf(pathname: string): TusUploadMount | undefined {
    return this.mounts.find((candidate) => matchesTusBase(pathname, candidate.basePath))
  }

  private readonly routing: StandardHandlerRoutingInterceptor<HandlerContext> = async (interceptorOptions) => {
    const { request, context: outerContext } = interceptorOptions
    const pathname = request.url.split(/[?#]/, 1)[0]
    const mount = this.mountOf(pathname)
    if (mount === undefined) {
      return interceptorOptions.next()
    }

    const atBase = pathname === mount.basePath
    const id = pathname.slice(mount.basePath.length + 1)
    if (!atBase && !TUS_ID_PATTERN.test(id)) {
      return interceptorOptions.next()
    }

    if (request.method === 'OPTIONS') {
      return tusAnswer(204, {
        'tus-version': TUS_VERSION,
        'tus-extension': 'termination,expiration',
        'tus-max-size': String(BACKUP_FILE_MAX_BYTES),
      })
    }
    if (atBase) {
      return interceptorOptions.next()
    }

    const target = tusProcedureOf(mount, request.method)
    if (target === undefined) {
      return interceptorOptions.next()
    }

    if (requestHeaderOf(request, 'tus-resumable') !== TUS_VERSION) {
      return tusPreconditionFailed()
    }
    if (request.method === 'PATCH') {
      if (requestHeaderOf(request, 'content-type') !== TUS_CONTENT_TYPE) {
        return tusRejection(415)
      }
      if (!TUS_OFFSET_PATTERN.test(requestHeaderOf(request, 'upload-offset'))) {
        return tusRejection(400)
      }
    }

    log.debug('Tus request rewritten to a procedure', { method: request.method, path: pathname, procedure: target })

    const stream = request.method === 'PATCH' ? await request.resolveBody('octet-stream') : undefined
    const offset = request.method === 'PATCH' ? Number(requestHeaderOf(request, 'upload-offset')) : 0
    const context =
      stream === undefined
        ? outerContext
        : unsafeCast<HandlerContext>({ ...outerContext, [tusRequestBodySymbol]: stream })
    const releaseStream = (): void => {
      if (stream instanceof ReadableStream) {
        void stream.cancel().catch(() => undefined)
      }
    }
    let result: StandardHandlerHandleResult
    try {
      result = await interceptorOptions.next(
        unsafeCast<TusRoutingOptions>({
          ...interceptorOptions,
          context,
          request: {
            ...request,
            method: 'POST',
            url: target,
            resolveBody: async () => ({ json: request.method === 'PATCH' ? { id, offset } : { id } }),
          },
        }),
      )
    } catch (error) {
      releaseStream()
      throw error
    }
    if (!result.matched) {
      releaseStream()
      return result
    }
    if (result.response.status >= 400) {
      releaseStream()
      return tusErrorOf(result)
    }
    if (request.method === 'HEAD') {
      const output = unsafeCast<{ offset: number; length: number; chunkSize: number }>(tusOutput(result))
      return tusAnswer(200, {
        'upload-offset': String(output.offset),
        'upload-length': String(output.length),
        [UPLOAD_CHUNK_SIZE_HEADER]: String(output.chunkSize),
        'cache-control': 'no-store',
        'tus-resumable': TUS_VERSION,
      })
    }
    if (request.method === 'PATCH') {
      const output = unsafeCast<{ offset: number }>(tusOutput(result))
      return tusAnswer(204, { 'upload-offset': String(output.offset), 'tus-resumable': TUS_VERSION })
    }
    return tusAnswer(204, { 'tus-resumable': TUS_VERSION })
  }
}

function tusProcedureOf(mount: TusUploadMount, method: string): `/${string}` | undefined {
  if (method === 'HEAD') {
    return mount.procedures.status
  }
  if (method === 'PATCH') {
    return mount.procedures.append
  }
  if (method === 'DELETE') {
    return mount.procedures.terminate
  }
  return undefined
}

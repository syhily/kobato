import type {
  StandardHandlerHandleResult,
  StandardHandlerOptions,
  StandardHandlerPlugin,
  StandardHandlerRoutingInterceptor,
  StandardHandlerRoutingInterceptorOptions,
} from '@orpc/server/standard'

import { BACKUP_FILE_MAX_BYTES } from '@kobato/api/contracts/account/setup'
import { TUS_VERSION, UPLOAD_CHUNK_SIZE_HEADER } from '@kobato/api/contracts/primitives'
import { isRecord } from '@kobato/api/floor/utils/type-guards'

import type { HandlerContext } from '../orpc-base'

import { getLogger } from '../../infra/logger'
import { matchesTusBase } from '../middlewares/tus-response'

const log = getLogger('tus.plugin')

const TUS_ID_PATTERN = /^[A-Za-z0-9-]{36}$/
const TUS_CONTENT_TYPE = 'application/offset+octet-stream'
const TUS_OFFSET_PATTERN = /^\d+$/

export const tusRequestBodySymbol = Symbol('kobato.tusRequestBody')

export function tusRequestBody(context: HandlerContext): ReadableStream<Uint8Array> | undefined {
  const body: unknown = Reflect.get(context, tusRequestBodySymbol)
  if (!(body instanceof ReadableStream)) {
    return undefined
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stream is written by this plugin from upload request bodies only
  return body as ReadableStream<Uint8Array>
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

function tusOutput(
  result: Extract<StandardHandlerHandleResult, { matched: true }>,
): Record<string, unknown> | undefined {
  const body: unknown = result.response.body
  return isRecord(body) && isRecord(body.json) ? body.json : undefined
}

function tusOffsetOf(output: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = output?.[key]
  return typeof value === 'number' ? value : undefined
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
    const context = stream === undefined ? outerContext : { ...outerContext, [tusRequestBodySymbol]: stream }
    const releaseStream = (): void => {
      if (stream instanceof ReadableStream) {
        void stream.cancel().catch(() => undefined)
      }
    }
    let result: StandardHandlerHandleResult
    try {
      const nextOptions = {
        ...interceptorOptions,
        context,
        request: {
          ...request,
          method: 'POST' as const,
          url: target,
          resolveBody: async () => ({ json: request.method === 'PATCH' ? { id, offset } : { id } }),
        },
      }
      result = await interceptorOptions.next(nextOptions)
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
      const output = tusOutput(result)
      const offset = tusOffsetOf(output, 'offset') ?? 0
      const length = tusOffsetOf(output, 'length') ?? 0
      const chunkSize = tusOffsetOf(output, 'chunkSize') ?? 0
      return tusAnswer(200, {
        'upload-offset': String(offset),
        'upload-length': String(length),
        [UPLOAD_CHUNK_SIZE_HEADER]: String(chunkSize),
        'cache-control': 'no-store',
        'tus-resumable': TUS_VERSION,
      })
    }
    if (request.method === 'PATCH') {
      const offset = tusOffsetOf(tusOutput(result), 'offset') ?? 0
      return tusAnswer(204, { 'upload-offset': String(offset), 'tus-resumable': TUS_VERSION })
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

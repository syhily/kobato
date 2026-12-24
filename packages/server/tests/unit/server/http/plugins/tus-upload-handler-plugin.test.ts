import type { StandardHandlerHandleResult, StandardHandlerRoutingInterceptorOptions } from '@orpc/server/standard'

import { BACKUP_FILE_MAX_BYTES } from '@kobato/api/contracts/account/setup'
import { TUS_VERSION, UPLOAD_CHUNK_SIZE_HEADER } from '@kobato/api/contracts/primitives'
import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { describe, expect, it } from 'vitest'

import type { HandlerContext } from '../../../../../src/http/request-context'

import {
  TusUploadHandlerPlugin,
  type TusUploadMount,
  tusRequestBody,
} from '../../../../../src/http/plugins/tus-upload-handler-plugin'

type RoutingOptions = StandardHandlerRoutingInterceptorOptions<HandlerContext>
type RoutingRequest = RoutingOptions['request']

const ADMIN_MOUNT = {
  basePath: '/rpc/tus/admin',
  procedures: {
    append: '/rpc/admin/uploads/append',
    status: '/rpc/admin/uploads/status',
    terminate: '/rpc/admin/uploads/terminate',
  },
} as const

const SETUP_MOUNT = {
  basePath: '/rpc/tus/account/setup',
  procedures: {
    append: '/rpc/account/setup/uploads/append',
    status: '/rpc/account/setup/uploads/status',
    terminate: '/rpc/account/setup/uploads/terminate',
  },
} as const

const ID = '0123456789abcdef0123456789abcdef0123'

function tusRequest(init: {
  method: string
  path: `/${string}`
  headers?: Record<string, string | undefined>
  body?: ReadableStream<Uint8Array>
}): RoutingRequest {
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(init.headers ?? {})) {
    if (value !== undefined) {
      headers[key.toLowerCase()] = value
    }
  }
  return {
    url: init.path,
    method: unsafeCast<RoutingRequest['method']>(init.method),
    headers,
    resolveBody: async () => init.body,
    signal: new AbortController().signal,
  }
}

interface RoutingRun {
  result: StandardHandlerHandleResult
  received: RoutingOptions | undefined
  options: RoutingOptions
  nextCalls: number
}

function harness(
  mounts: readonly TusUploadMount[],
  result:
    | StandardHandlerHandleResult
    | ((passed: RoutingOptions | undefined) => Promise<StandardHandlerHandleResult>) = { matched: false },
): { run(request: RoutingRequest): Promise<RoutingRun> } {
  const plugin = new TusUploadHandlerPlugin(mounts)
  const routing = plugin.init({}).routingInterceptors![0]!
  return {
    async run(request: RoutingRequest): Promise<RoutingRun> {
      const options = unsafeCast<RoutingOptions>({ prefix: '/rpc', context: unsafeCast<HandlerContext>({}), request })
      let nextCalls = 0
      let received: RoutingOptions | undefined
      const next = (passed: RoutingOptions | undefined = options): Promise<StandardHandlerHandleResult> => {
        nextCalls += 1
        received = passed
        return typeof result === 'function' ? result(passed) : Promise.resolve(result)
      }
      const outcome = await routing({ ...options, next })
      return { result: outcome, received, options, nextCalls }
    },
  }
}

function successResult(output: unknown): StandardHandlerHandleResult {
  return { matched: true, response: { status: 200, headers: {}, body: { json: output } } }
}

function patchHeaders(overrides: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return {
    'Tus-Resumable': TUS_VERSION,
    'Content-Type': 'application/offset+octet-stream',
    'Upload-Offset': '0',
    ...overrides,
  }
}

describe('TusUploadHandlerPlugin — short answers', () => {
  it('answers OPTIONS at the base path with the capability headers without a procedure', async () => {
    const route = harness([ADMIN_MOUNT])

    const { result, nextCalls } = await route.run(tusRequest({ method: 'OPTIONS', path: '/rpc/tus/admin' }))

    expect(nextCalls).toBe(0)
    expect(result).toMatchObject({
      matched: true,
      response: {
        status: 204,
        headers: {
          'tus-version': TUS_VERSION,
          'tus-extension': 'termination,expiration',
          'tus-max-size': String(BACKUP_FILE_MAX_BYTES),
        },
        body: undefined,
      },
    })
  })

  it('answers OPTIONS at a valid upload id', async () => {
    const route = harness([ADMIN_MOUNT])

    const { result, nextCalls } = await route.run(tusRequest({ method: 'OPTIONS', path: `/rpc/tus/admin/${ID}` }))

    expect(nextCalls).toBe(0)
    expect(result).toMatchObject({ matched: true, response: { status: 204 } })
  })

  it('answers 412 with the version headers when Tus-Resumable is missing or wrong', async () => {
    for (const headers of [undefined, { 'Tus-Resumable': '0.2.2' }]) {
      const route = harness([ADMIN_MOUNT])

      const { result, nextCalls } = await route.run(
        tusRequest({ method: 'HEAD', path: `/rpc/tus/admin/${ID}`, headers }),
      )

      expect(nextCalls).toBe(0)
      expect(result).toMatchObject({
        matched: true,
        response: {
          status: 412,
          headers: { 'tus-version': TUS_VERSION, 'tus-resumable': TUS_VERSION },
          body: undefined,
        },
      })
    }
  })

  it('answers 415 when a PATCH misses the octet-stream content type', async () => {
    const route = harness([ADMIN_MOUNT])

    const { result, nextCalls } = await route.run(
      tusRequest({ method: 'PATCH', path: `/rpc/tus/admin/${ID}`, headers: { 'Tus-Resumable': TUS_VERSION } }),
    )

    expect(nextCalls).toBe(0)
    expect(result).toMatchObject({
      matched: true,
      response: { status: 415, headers: { 'tus-resumable': TUS_VERSION } },
    })
  })

  it('answers 400 when a PATCH carries a missing or non-integer Upload-Offset', async () => {
    for (const overrides of [
      { 'Upload-Offset': undefined },
      { 'Upload-Offset': 'nope' },
      { 'Upload-Offset': '-1' },
      { 'Upload-Offset': '1.5' },
    ]) {
      const route = harness([ADMIN_MOUNT])

      const { result, nextCalls } = await route.run(
        tusRequest({ method: 'PATCH', path: `/rpc/tus/admin/${ID}`, headers: patchHeaders(overrides) }),
      )

      expect(nextCalls).toBe(0)
      expect(result).toMatchObject({
        matched: true,
        response: { status: 400, headers: { 'tus-resumable': TUS_VERSION } },
      })
    }
  })
})

describe('TusUploadHandlerPlugin — fall-through', () => {
  it.each([
    ['a non-tus path', tusRequest({ method: 'POST', path: '/rpc/admin/uploads/create' })],
    [
      'a path outside every mount',
      tusRequest({ method: 'GET', path: '/rpc/tus/other/00000000000000000000000000000000' }),
    ],
    [
      'a malformed id',
      tusRequest({ method: 'POST', path: '/rpc/tus/admin/short', headers: { 'Tus-Resumable': TUS_VERSION } }),
    ],
    [
      'an unsupported verb',
      tusRequest({ method: 'GET', path: `/rpc/tus/admin/${ID}`, headers: { 'Tus-Resumable': TUS_VERSION } }),
    ],
    ['an OPTIONS request below the base path', tusRequest({ method: 'OPTIONS', path: '/rpc/tus/admin/a/b/c' })],
    ['an OPTIONS request at a malformed id', tusRequest({ method: 'OPTIONS', path: '/rpc/tus/admin/short' })],
    [
      'a HEAD request at the bare base path',
      tusRequest({ method: 'HEAD', path: '/rpc/tus/admin', headers: { 'Tus-Resumable': TUS_VERSION } }),
    ],
  ] as ReadonlyArray<[string, RoutingRequest]>)(
    'passes the identical options to next() for %s',
    async (_name, request) => {
      const route = harness([ADMIN_MOUNT])

      const { received, options, nextCalls } = await route.run(request)

      expect(nextCalls).toBe(1)
      expect(received).toBe(options)
    },
  )
})

describe('TusUploadHandlerPlugin — rewrites', () => {
  it('rewrites HEAD to the status procedure and builds the 200 tus response', async () => {
    const route = harness([ADMIN_MOUNT], successResult({ offset: 7, length: 4096, chunkSize: 1024 }))

    const { result, received, nextCalls } = await route.run(
      tusRequest({ method: 'HEAD', path: `/rpc/tus/admin/${ID}`, headers: { 'Tus-Resumable': TUS_VERSION } }),
    )

    expect(nextCalls).toBe(1)
    const passed = received!
    expect(passed.request.method).toBe('POST')
    expect(passed.request.url).toBe('/rpc/admin/uploads/status')
    expect(await passed.request.resolveBody()).toEqual({ json: { id: ID } })
    expect(tusRequestBody(unsafeCast<HandlerContext>(passed.context))).toBeUndefined()
    expect(result).toMatchObject({
      matched: true,
      response: {
        status: 200,
        headers: {
          'upload-offset': '7',
          'upload-length': '4096',
          [UPLOAD_CHUNK_SIZE_HEADER]: '1024',
          'cache-control': 'no-store',
          'tus-resumable': TUS_VERSION,
        },
        body: undefined,
      },
    })
  })

  it('rewrites PATCH to the append procedure, parks the stream on the context and answers 204', async () => {
    const stream = new ReadableStream<Uint8Array>()
    const route = harness([ADMIN_MOUNT], successResult({ offset: 2048 }))

    const { result, received, nextCalls } = await route.run(
      tusRequest({
        method: 'PATCH',
        path: `/rpc/tus/admin/${ID}`,
        headers: patchHeaders({ 'Upload-Offset': '1024' }),
        body: stream,
      }),
    )

    expect(nextCalls).toBe(1)
    const passed = received!
    expect(passed.request.method).toBe('POST')
    expect(passed.request.url).toBe('/rpc/admin/uploads/append')
    expect(await passed.request.resolveBody()).toEqual({ json: { id: ID, offset: 1024 } })
    expect(tusRequestBody(unsafeCast<HandlerContext>(passed.context))).toBe(stream)
    expect(result).toMatchObject({
      matched: true,
      response: {
        status: 204,
        headers: { 'upload-offset': '2048', 'tus-resumable': TUS_VERSION },
        body: undefined,
      },
    })
  })

  it('rewrites DELETE to the terminate procedure and answers 204', async () => {
    const route = harness([ADMIN_MOUNT], successResult(undefined))

    const { result, received, nextCalls } = await route.run(
      tusRequest({ method: 'DELETE', path: `/rpc/tus/admin/${ID}`, headers: { 'Tus-Resumable': TUS_VERSION } }),
    )

    expect(nextCalls).toBe(1)
    const passed = received!
    expect(passed.request.method).toBe('POST')
    expect(passed.request.url).toBe('/rpc/admin/uploads/terminate')
    expect(await passed.request.resolveBody()).toEqual({ json: { id: ID } })
    expect(result).toMatchObject({
      matched: true,
      response: { status: 204, headers: { 'tus-resumable': TUS_VERSION }, body: undefined },
    })
  })

  it('rewrites the setup mount to its own procedure urls', async () => {
    const route = harness([ADMIN_MOUNT, SETUP_MOUNT], successResult({ offset: 1 }))

    const { received } = await route.run(
      tusRequest({
        method: 'PATCH',
        path: `/rpc/tus/account/setup/${ID}`,
        headers: patchHeaders(),
        body: new ReadableStream<Uint8Array>(),
      }),
    )

    expect(received!.request.url).toBe('/rpc/account/setup/uploads/append')
  })

  it('keeps an error result with its status, body and headers, adds Tus-Resumable and cancels the stream', async () => {
    let cancelled = false
    const stream = new ReadableStream<Uint8Array>({
      cancel() {
        cancelled = true
      },
    })
    const errorBody = { json: { code: 'NOT_FOUND', message: 'gone' } }
    const route = harness([ADMIN_MOUNT], {
      matched: true,
      response: { status: 404, headers: { 'x-keep': 'yes' }, body: errorBody },
    })

    const { result } = await route.run(
      tusRequest({ method: 'PATCH', path: `/rpc/tus/admin/${ID}`, headers: patchHeaders(), body: stream }),
    )

    expect(result).toMatchObject({
      matched: true,
      response: { status: 404, headers: { 'x-keep': 'yes', 'tus-resumable': TUS_VERSION }, body: errorBody },
    })
    expect(cancelled).toBe(true)
  })

  it('cancels the parked stream when next() throws before rethrowing', async () => {
    let cancelled = false
    const stream = new ReadableStream<Uint8Array>({
      cancel() {
        cancelled = true
      },
    })
    const route = harness([ADMIN_MOUNT], async () => {
      throw new Error('procedure exploded')
    })

    await expect(
      route.run(tusRequest({ method: 'PATCH', path: `/rpc/tus/admin/${ID}`, headers: patchHeaders(), body: stream })),
    ).rejects.toThrow('procedure exploded')

    expect(cancelled).toBe(true)
  })

  it('cancels the parked stream when next() returns an unmatched result', async () => {
    let cancelled = false
    const stream = new ReadableStream<Uint8Array>({
      cancel() {
        cancelled = true
      },
    })
    const route = harness([ADMIN_MOUNT])

    const { result } = await route.run(
      tusRequest({ method: 'PATCH', path: `/rpc/tus/admin/${ID}`, headers: patchHeaders(), body: stream }),
    )

    expect(result).toEqual({ matched: false })
    expect(cancelled).toBe(true)
  })

  it('returns an unmatched next() result as is', async () => {
    const route = harness([ADMIN_MOUNT])

    const { result } = await route.run(
      tusRequest({ method: 'HEAD', path: `/rpc/tus/admin/${ID}`, headers: { 'Tus-Resumable': TUS_VERSION } }),
    )

    expect(result).toEqual({ matched: false })
  })
})

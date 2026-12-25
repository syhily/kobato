import type { KobatoServerClient } from '@kobato/api/client/create-server-client'
import type { ContentBootstrapOutput } from '@kobato/api/contracts/public/content'
import type { AnyProcedureContract } from '@orpc/contract'

import { createKobatoServerClient } from '@kobato/api/client/create-server-client'
import { apiContract } from '@kobato/api/contract'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { os, type AnyRouter } from '@orpc/server'
import { RPCHandler } from '@orpc/server/fetch'

type ContractLeafPaths<T> = {
  [K in keyof T & string]: NonNullable<T[K]> extends AnyProcedureContract
    ? K
    : `${K}.${ContractLeafPaths<NonNullable<T[K]>>}`
}[keyof T & string]

export type StubRoute = ContractLeafPaths<typeof apiContract>

export interface StubCall {
  path: StubRoute
  input: Record<string, unknown> | undefined
}

export interface StubRequestContext {
  request: Request
  responseHeaders: Headers
}

export type StubHandler = (input: Record<string, unknown>, context: StubRequestContext) => unknown

export function stubWithEtag(
  etag: string,
  body: unknown,
): (input: Record<string, unknown>, context: StubRequestContext) => unknown {
  return (_input, { responseHeaders }) => {
    responseHeaders.set('ETag', etag)
    return body
  }
}

export function conditionalStubResponse(
  etag: string,
  body: unknown,
): (input: Record<string, unknown>, context: StubRequestContext) => unknown {
  return (_input, { request, responseHeaders }) => {
    responseHeaders.set('ETag', etag)
    const ifNoneMatch = request.headers.get('if-none-match')
    if (
      ifNoneMatch !== null &&
      (ifNoneMatch === etag ||
        ifNoneMatch === '*' ||
        ifNoneMatch
          .split(',')
          .map((s) => s.trim())
          .includes(etag))
    ) {
      return { kind: 'not-modified', etag }
    }
    return body
  }
}

export const STUB_BOOTSTRAP: ContentBootstrapOutput = {
  admin: false,
  currentUser: null,
  blogSettings: null,
  fonts: null,
  theme: null,
  csrfToken: 'csrf-token',
  installState: 'installed',
  i18n: { locale: 'zh-CN', revision: 'rev', messages: {} },
  rum: null,
}

export interface StubKobato {
  client: KobatoServerClient['client']
  calls: StubCall[]
  setInboundRequest: (request: Request) => void
}

const STUB_ROUTES = new Set<string>()
collectLeafPaths(apiContract, [], STUB_ROUTES)

function collectLeafPaths(node: unknown, prefix: string[], out: Set<string>): void {
  if (node === null || typeof node !== 'object') {
    return
  }
  if ('~orpc' in node) {
    out.add(prefix.join('.'))
    return
  }
  for (const [key, child] of Object.entries(node)) {
    collectLeafPaths(child, [...prefix, key], out)
  }
}

function isStubRoute(path: string): path is StubRoute {
  return STUB_ROUTES.has(path)
}

type StubRouterNode = Record<string, AnyRouter>

function isStubRouterNode(value: unknown): value is StubRouterNode {
  return isRecord(value) && !('~orpc' in value)
}

function buildStubRpcHandler(routes: Partial<Record<StubRoute, StubHandler>>, calls: StubCall[]) {
  const root: StubRouterNode = {}
  for (const [path, handle] of Object.entries(routes)) {
    if (handle === undefined) {
      continue
    }
    const segments = path.split('.')
    if (!isStubRoute(path)) {
      throw new Error(`unknown stub route: ${path}`)
    }
    let node: StubRouterNode = root
    for (const segment of segments.slice(0, -1)) {
      const next: unknown = node[segment]
      if (next !== undefined && !isStubRouterNode(next)) {
        throw new Error(`stub route segment ${segment} collides with a non-object node`)
      }
      const nextNode: StubRouterNode = isStubRouterNode(next) ? next : {}
      node[segment] = nextNode
      node = nextNode
    }
    node[segments[segments.length - 1]] = os.$context<StubRequestContext>().handler(async ({ input, context }) => {
      const inputRecord = isRecord(input) ? input : {}
      calls.push({ path, input: input === undefined ? undefined : inputRecord })
      return handle(inputRecord, context)
    })
  }
  return new RPCHandler(root)
}

async function handleStubRpc(rpcHandler: ReturnType<typeof buildStubRpcHandler>, request: Request): Promise<Response> {
  const responseHeaders = new Headers()
  const result = await rpcHandler.handle(request, { prefix: '/rpc', context: { request, responseHeaders } })
  const response = result.response ?? new Response('no matching stub procedure', { status: 404 })
  const merged = new Headers(response.headers)
  responseHeaders.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') {
      merged.append(key, value)
    } else {
      merged.set(key, value)
    }
  })
  return new Response(response.body, { status: response.status, headers: merged })
}

function stubRoutes(handlers: Partial<Record<StubRoute, StubHandler>>): Partial<Record<StubRoute, StubHandler>> {
  return {
    'public.content.bootstrap': () => STUB_BOOTSTRAP,
    ...handlers,
  }
}

export function createStubKobato(handlers: Partial<Record<StubRoute, StubHandler>>): StubKobato {
  const calls: StubCall[] = []
  const rpcHandler = buildStubRpcHandler(stubRoutes(handlers), calls)
  let inboundRequest = new Request('http://sayaka.test/')
  const { client } = createKobatoServerClient({
    url: 'http://kobato.test/rpc',
    request: inboundRequest,
    fetch: async (requestUrl, init) => {
      const headers = new Headers(init?.headers)
      const ifNoneMatch = inboundRequest.headers.get('if-none-match')
      if (ifNoneMatch !== null) {
        headers.set('if-none-match', ifNoneMatch)
      }
      return handleStubRpc(rpcHandler, new Request(requestUrl, { ...init, headers }))
    },
  })
  return {
    client,
    calls,
    setInboundRequest: (request) => {
      inboundRequest = request
    },
  }
}

export interface StubRelayRequest {
  url: string
  forwardedFor: string | null
  csrfToken: string | null
}

export interface InstalledStubKobatoFetch {
  calls: StubCall[]
  requests: StubRelayRequest[]
  restore(): void
}

export interface StubFetchOptions {
  bypass?: (request: Request) => Promise<Response> | Response | undefined
}

export function installStubKobatoFetch(
  handlers: Partial<Record<StubRoute, StubHandler>>,
  options: StubFetchOptions = {},
): InstalledStubKobatoFetch {
  const calls: StubCall[] = []
  const requests: StubRelayRequest[] = []
  const rpcHandler = buildStubRpcHandler(stubRoutes(handlers), calls)
  const stubFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = input instanceof Request ? input : new Request(input, init)
    requests.push({
      url: request.url,
      forwardedFor: request.headers.get('x-forwarded-for'),
      csrfToken: request.headers.get('x-csrf-token'),
    })
    if (options.bypass !== undefined) {
      const bypassed = await options.bypass(request)
      if (bypassed !== undefined) {
        return bypassed
      }
    }
    const result = await rpcHandler.handle(request, { prefix: '/rpc' })
    return result.response ?? new Response('no matching stub procedure', { status: 404 })
  }
  const previous = globalThis.fetch
  globalThis.fetch = stubFetch
  return {
    calls,
    requests,
    restore() {
      globalThis.fetch = previous
    },
  }
}

function parseDataEnvelope(result: unknown): unknown {
  if (!isRecord(result) || !('data' in result)) {
    throw new Error('parseLoaderData expected a data wrapper result')
  }
  return result.data
}

export function parseLoaderData<T>(result: unknown, schema: { parse(value: unknown): T }): T {
  return schema.parse(parseDataEnvelope(result))
}

export function loaderHeaders(result: unknown): Record<string, string> {
  if (!isRecord(result) || !isRecord(result.init) || !isRecord(result.init.headers)) {
    return {}
  }
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(result.init.headers)) {
    if (typeof value === 'string') {
      headers[key] = value
    }
  }
  return headers
}

export function stubCallsFor(stub: StubKobato, path: StubRoute): StubCall[] {
  return stub.calls.filter((call) => call.path === path)
}

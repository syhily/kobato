import type { HandlerContext } from '@kobato/server/http/request-context'
import type { MakeRequestContextOptions } from '@kobato/server/tests/utils/request-context'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { apiRouter } from '@kobato/server/http/api-router'
import { domainErrorBoundaryInterceptor } from '@kobato/server/http/orpc-base'
import { makeRequestContext } from '@kobato/server/tests/utils/request-context'
import { createRouterClient } from '@orpc/server'
import { vi } from 'vitest'

interface OrpcStubState {
  context: HandlerContext | null
}

const state: OrpcStubState = { context: null }

type AnyRecord = Record<string, unknown>

interface StubCall {
  (...args: unknown[]): unknown
  path: string[]
}

function makeStubNode(path: string[]): StubCall {
  const call = testFixture<StubCall>((args?: unknown) => {
    const context = state.context
    if (context === null) {
      throw new Error('orpc stub context is not set — call stubRouteRequestContext() first')
    }
    let node: unknown = createRouterClient(apiRouter, {
      context,
      interceptors: [domainErrorBoundaryInterceptor],
    })
    for (const key of path) {
      node = testFixture<AnyRecord>(node)[key]
    }
    return testFixture<(args?: unknown) => unknown>(node)(args)
  })
  call.path = path
  return new Proxy(call, {
    get(_target, prop) {
      if (typeof prop !== 'string') {
        return undefined
      }
      return makeStubNode([...path, prop])
    },
  })
}

const stubOrpc = makeStubNode([])

export function stubRouteRequestContext(options: MakeRequestContextOptions = {}): HandlerContext {
  const requestContext = makeRequestContext(options)
  state.context = requestContext
  return requestContext
}

export function orpcStubCookies(): string[] {
  return state.context?.responseHeaders.getSetCookie() ?? []
}

export function createOrpcClientMockModule() {
  return {
    orpc: stubOrpc,
    setCsrfToken: vi.fn(),
  }
}

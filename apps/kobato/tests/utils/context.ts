import type { HandlerContext } from '@kobato/server/http/request-context'
import type { MakeRequestContextOptions } from '@kobato/server/tests/utils/request-context'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { stubRouteRequestContext } from '@tests/utils/orpc-client-mock'

export function makeRouteContext(options: MakeRequestContextOptions = {}): HandlerContext {
  return stubRouteRequestContext(options)
}

// oxlint-disable-next-line typescript/no-unnecessary-type-parameters
export function unwrapLoaderData<T>(value: unknown): T {
  if (value !== null && typeof value === 'object' && 'data' in value) {
    return testFixture<{ data: T }>(value).data
  }
  return testFixture<T>(value)
}

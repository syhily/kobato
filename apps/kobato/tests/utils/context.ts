import type { RequestContext } from '@kobato/server/http/request-context'
import type { MakeRequestContextOptions } from '@kobato/server/tests/utils/request-context'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { stubRouteRequestContext } from '@tests/utils/orpc-client-mock'

export function makeRouteContext(options: MakeRequestContextOptions = {}): RequestContext {
  return stubRouteRequestContext(options)
}

// oxlint-disable-next-line typescript/no-unnecessary-type-parameters
export function unwrapLoaderData<T>(value: unknown): T {
  if (value !== null && typeof value === 'object' && 'data' in value) {
    return unsafeCast<{ data: T }>(value).data
  }
  return unsafeCast<T>(value)
}

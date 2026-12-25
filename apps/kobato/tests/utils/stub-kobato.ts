import type {
  InstalledStubKobatoFetch,
  StubFetchOptions,
  StubHandler,
  StubRoute,
} from '@kobato/sdk/testing/stub-kobato'

import { setCsrfToken } from '@kobato/sdk/browser/client'
import { installStubKobatoFetch } from '@kobato/sdk/testing/stub-kobato'
import { afterEach } from 'vitest'

let installed: InstalledStubKobatoFetch | null = null

afterEach(() => {
  if (installed !== null) {
    installed.restore()
    installed = null
  }
})

export interface StubbedKobato {
  calls: InstalledStubKobatoFetch['calls']
  requests: InstalledStubKobatoFetch['requests']
  callsFor(path: StubRoute): (Record<string, unknown> | undefined)[]
}

export function installStubKobato(
  handlers: Partial<Record<StubRoute, StubHandler>>,
  options: StubFetchOptions = {},
): StubbedKobato {
  installed?.restore()
  setCsrfToken('')
  const session = installStubKobatoFetch(handlers, options)
  installed = session
  return {
    calls: session.calls,
    requests: session.requests,
    callsFor(path) {
      return session.calls.filter((call) => call.path === path).map((call) => call.input)
    },
  }
}

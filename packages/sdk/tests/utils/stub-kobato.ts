import type { StubHandler, StubRoute } from '@kobato/sdk/testing/stub-kobato'

import { setCsrfToken } from '@kobato/sdk/browser/client'
import { installStubKobatoFetch } from '@kobato/sdk/testing/stub-kobato'
import { afterEach } from 'vitest'

let installed: ReturnType<typeof installStubKobatoFetch> | null = null

export interface StubbedKobato {
  callsFor(path: StubRoute): (Record<string, unknown> | undefined)[]
}

export function installStubKobato(handlers: Partial<Record<StubRoute, StubHandler>>): StubbedKobato {
  installed?.restore()
  setCsrfToken('')
  installed = installStubKobatoFetch(handlers)
  return {
    callsFor(path) {
      return installed!.calls.filter((call) => call.path === path).map((call) => call.input)
    },
  }
}

afterEach(() => {
  installed?.restore()
  installed = null
})

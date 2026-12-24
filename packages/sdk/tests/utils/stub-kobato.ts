import { afterEach } from 'vitest'

import type { StubHandler, StubRoute } from '../../src/testing/stub-kobato'

import { setCsrfToken } from '../../src/browser/client'
import { installStubKobatoFetch } from '../../src/testing/stub-kobato'

let installed: ReturnType<typeof installStubKobatoFetch> | null = null

export interface StubbedKobato {
  callsFor(path: StubRoute): Record<string, unknown>[]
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

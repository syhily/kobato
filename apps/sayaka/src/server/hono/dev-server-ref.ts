import type { ViteDevServer } from 'vite'

import { isRecord } from '@kobato/api/floor/utils/type-guards'

const DEV_SERVER_SLOT = Symbol.for('kobato.vite-dev-server')

export function getViteDevServer(): ViteDevServer | undefined {
  const candidate: unknown = Reflect.get(globalThis, DEV_SERVER_SLOT)
  return isViteDevServer(candidate) ? candidate : undefined
}

function isViteDevServer(value: unknown): value is ViteDevServer {
  return isRecord(value) && 'httpServer' in value
}

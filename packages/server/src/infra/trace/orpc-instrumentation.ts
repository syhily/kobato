import type { TracerProvider } from '@opentelemetry/sdk-trace'

import { ORPCInstrumentation } from '@orpc/opentelemetry'

import { getLogger } from '../logger'

const log = getLogger('trace.orpc')

const NOOP = (): void => undefined

export function startOrpcInstrumentation(provider: TracerProvider): () => void {
  try {
    const instrumentation = new ORPCInstrumentation({ propagation: { inject: false, extract: true } })
    instrumentation.setTracerProvider(provider)
    instrumentation.enable()
    return () => {
      if (instrumentation.isEnabled()) {
        instrumentation.disable()
      }
    }
  } catch (error) {
    log.warn('oRPC tracing instrumentation could not start; RPC spans stay disabled', {
      error: error instanceof Error ? error.name : typeof error,
    })
    return NOOP
  }
}

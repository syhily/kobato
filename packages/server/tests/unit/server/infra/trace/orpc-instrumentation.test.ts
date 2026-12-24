import { TracerProvider } from '@opentelemetry/sdk-trace'
import { describe, expect, it } from 'vitest'

import { startOrpcInstrumentation } from '../../../../../src/infra/trace/orpc-instrumentation'

describe('startOrpcInstrumentation', () => {
  it('never throws and always hands back an idempotent cleanup', () => {
    const stop = startOrpcInstrumentation(new TracerProvider())
    expect(typeof stop).toBe('function')
    expect(() => {
      stop()
      stop()
    }).not.toThrow()
  })
})

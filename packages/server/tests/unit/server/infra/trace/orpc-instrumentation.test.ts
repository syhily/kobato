import { startOrpcInstrumentation } from '@kobato/server/infra/trace/orpc-instrumentation'
import { TracerProvider } from '@opentelemetry/sdk-trace'
import { describe, expect, it } from 'vitest'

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

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import trackEvent, { setTelemetryHandler } from '@kobato/inkling/utils/analytics'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('the telemetry channel', () => {
  let restore: () => void

  beforeEach(() => {
    ;(window as { plausible?: unknown }).plausible = undefined
    ;(window as { posthog?: unknown }).posthog = undefined
    restore = setTelemetryHandler(undefined)
  })

  afterEach(() => {
    restore()
    vi.restoreAllMocks()
  })

  describe('the default adapter', () => {
    it('calls plausible when available', () => {
      const plausible = vi.fn()
      window.plausible = testFixture<typeof window.plausible>(plausible)

      trackEvent('test-event', { foo: 'bar' })

      expect(plausible).toHaveBeenCalledWith('test-event', { props: { foo: 'bar' } })
    })

    it('falls back to a queueing function when plausible is missing', () => {
      trackEvent('test-event', { foo: 'bar' })

      expect(typeof window.plausible).toBe('function')
      expect(testFixture<{ q?: unknown[] }>(window.plausible).q).toHaveLength(1)
    })

    it('calls posthog.capture when available', () => {
      const capture = vi.fn()
      window.posthog = testFixture<typeof window.posthog>({ capture })

      trackEvent('test-event', { foo: 'bar' })

      expect(capture).toHaveBeenCalledWith('test-event', { foo: 'bar' })
    })
  })

  describe('the host port', () => {
    it('routes events to the host handler instead of the vendors', () => {
      const hostHandler = vi.fn()
      const plausible = vi.fn()
      window.plausible = testFixture<typeof window.plausible>(plausible)
      restore()
      restore = setTelemetryHandler(hostHandler)

      trackEvent('test-event', { foo: 'bar' })

      expect(hostHandler).toHaveBeenCalledWith('test-event', { foo: 'bar' })
      expect(plausible).not.toHaveBeenCalled()
    })

    it('restores the default adapter on teardown', () => {
      const hostHandler = vi.fn()
      const plausible = vi.fn()
      window.plausible = testFixture<typeof window.plausible>(plausible)
      const restoreHost = setTelemetryHandler(hostHandler)

      restoreHost()
      trackEvent('test-event', { foo: 'bar' })

      expect(plausible).toHaveBeenCalled()
    })

    it('keeps the surviving handler when stacked composers unmount out of order', () => {
      const firstHandler = vi.fn()
      const secondHandler = vi.fn()
      const restoreFirst = setTelemetryHandler(firstHandler)
      const restoreSecond = setTelemetryHandler(secondHandler)

      restoreFirst()
      trackEvent('test-event', { foo: 'bar' })

      expect(secondHandler).toHaveBeenCalledWith('test-event', { foo: 'bar' })
      expect(firstHandler).not.toHaveBeenCalled()

      restoreSecond()
    })

    it('restores the default adapter once every stacked composer has unmounted', () => {
      const plausible = vi.fn()
      window.plausible = testFixture<typeof window.plausible>(plausible)
      const restoreFirst = setTelemetryHandler(vi.fn())
      const restoreSecond = setTelemetryHandler(vi.fn())

      restoreFirst()
      restoreSecond()
      trackEvent('test-event', { foo: 'bar' })

      expect(plausible).toHaveBeenCalled()
    })
  })
})

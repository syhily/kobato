import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const GUARD_KEY = 'chunk-error-reload-attempted-at'

function runWithSuspendedReload(dispatch: () => void) {
  const originalAnimationFrame = window.requestAnimationFrame
  window.requestAnimationFrame = vi.fn(() => 0)
  try {
    act(dispatch)
  } finally {
    window.requestAnimationFrame = originalAnimationFrame
  }
}

function dispatchChunkError() {
  const event = new ErrorEvent('error', { cancelable: true, error: new Error('Loading chunk 5 failed.') })
  runWithSuspendedReload(() => window.dispatchEvent(event))
  return event
}

function dispatchChunkMessageError() {
  const event = new ErrorEvent('error', { cancelable: true, message: 'Loading chunk 5 failed.' })
  window.dispatchEvent(event)
  return event
}

function dispatchUnrelatedError() {
  const event = new ErrorEvent('error', { cancelable: true, error: new Error('unrelated') })
  window.dispatchEvent(event)
  return event
}

function dispatchChunkRejection() {
  const event = new PromiseRejectionEvent('unhandledrejection', {
    cancelable: true,
    promise: Promise.resolve(),
    reason: new Error('Loading chunk 5 failed.'),
  })
  runWithSuspendedReload(() => window.dispatchEvent(event))
  return event
}

function dispatchUnrelatedRejection() {
  const event = new PromiseRejectionEvent('unhandledrejection', {
    cancelable: true,
    promise: Promise.resolve(),
    reason: new Error('unrelated'),
  })
  window.dispatchEvent(event)
  return event
}

async function freshRecoveryModule() {
  vi.resetModules()
  return Promise.all([
    import('../../../src/document/use-chunk-error-recovery'),
    import('../../../src/document/chunk-reload'),
  ])
}

afterEach(() => {
  window.sessionStorage.removeItem(GUARD_KEY)
})

describe('useChunkErrorRecovery', () => {
  it('prevents the default of a chunk ErrorEvent and starts the reload', async () => {
    const [{ useChunkErrorRecovery }, { subscribeChunkReload }] = await freshRecoveryModule()
    const listener = vi.fn()
    const unsubscribe = subscribeChunkReload(listener)

    function Probe() {
      useChunkErrorRecovery()
      return null
    }
    const view = render(<Probe />)

    const event = dispatchChunkError()

    expect(event.defaultPrevented).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    view.unmount()
  })

  it('leaves an unrelated ErrorEvent alone', async () => {
    const [{ useChunkErrorRecovery }, { subscribeChunkReload }] = await freshRecoveryModule()
    const listener = vi.fn()
    const unsubscribe = subscribeChunkReload(listener)

    function Probe() {
      useChunkErrorRecovery()
      return null
    }
    const view = render(<Probe />)

    const event = dispatchUnrelatedError()

    expect(event.defaultPrevented).toBe(false)
    expect(listener).not.toHaveBeenCalled()
    unsubscribe()
    view.unmount()
  })

  it('stops handling ErrorEvents after unmount', async () => {
    const [{ useChunkErrorRecovery }, { subscribeChunkReload }] = await freshRecoveryModule()
    const listener = vi.fn()
    const unsubscribe = subscribeChunkReload(listener)

    function Probe() {
      useChunkErrorRecovery()
      return null
    }
    const view = render(<Probe />)
    view.unmount()

    const event = dispatchChunkMessageError()

    expect(event.defaultPrevented).toBe(false)
    expect(listener).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('prevents the default of a chunk PromiseRejectionEvent and starts the reload', async () => {
    const [{ useChunkErrorRecovery }, { subscribeChunkReload }] = await freshRecoveryModule()
    const listener = vi.fn()
    const unsubscribe = subscribeChunkReload(listener)

    function Probe() {
      useChunkErrorRecovery()
      return null
    }
    const view = render(<Probe />)

    const event = dispatchChunkRejection()

    expect(event.defaultPrevented).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    view.unmount()
  })

  it('leaves an unrelated PromiseRejectionEvent alone', async () => {
    const [{ useChunkErrorRecovery }, { subscribeChunkReload }] = await freshRecoveryModule()
    const listener = vi.fn()
    const unsubscribe = subscribeChunkReload(listener)

    function Probe() {
      useChunkErrorRecovery()
      return null
    }
    const view = render(<Probe />)

    const event = dispatchUnrelatedRejection()

    expect(event.defaultPrevented).toBe(false)
    expect(listener).not.toHaveBeenCalled()
    unsubscribe()
    view.unmount()
  })

  it('stops handling PromiseRejectionEvents after unmount', async () => {
    const [{ useChunkErrorRecovery }, { subscribeChunkReload }] = await freshRecoveryModule()
    const listener = vi.fn()
    const unsubscribe = subscribeChunkReload(listener)

    function Probe() {
      useChunkErrorRecovery()
      return null
    }
    const view = render(<Probe />)
    view.unmount()

    const event = new PromiseRejectionEvent('unhandledrejection', {
      cancelable: true,
      promise: Promise.resolve(),
      reason: new Error('Loading chunk 5 failed.'),
    })
    window.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
    expect(listener).not.toHaveBeenCalled()
    unsubscribe()
  })
})

describe('useReloadOnChunkError', () => {
  it('notifies the reload listeners once when the error is a chunk-load error', async () => {
    const [{ useReloadOnChunkError }, { subscribeChunkReload }] = await freshRecoveryModule()
    const listener = vi.fn()
    const unsubscribe = subscribeChunkReload(listener)

    function ReloadProbe() {
      useReloadOnChunkError(new Error('Loading chunk 5 failed.'))
      return null
    }
    runWithSuspendedReload(() => {
      render(<ReloadProbe />)
    })

    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('leaves the reload listeners alone when the error is unrelated', async () => {
    const [{ useReloadOnChunkError }, { subscribeChunkReload }] = await freshRecoveryModule()
    const listener = vi.fn()
    const unsubscribe = subscribeChunkReload(listener)

    function ReloadProbe() {
      useReloadOnChunkError(new Error('unrelated'))
      return null
    }
    render(<ReloadProbe />)

    expect(listener).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('leaves the reload listeners alone when the error is null', async () => {
    const [{ useReloadOnChunkError }, { subscribeChunkReload }] = await freshRecoveryModule()
    const listener = vi.fn()
    const unsubscribe = subscribeChunkReload(listener)

    function ReloadProbe() {
      useReloadOnChunkError(null)
      return null
    }
    render(<ReloadProbe />)

    expect(listener).not.toHaveBeenCalled()
    unsubscribe()
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'

import { waitForReady } from '@/ui/shared/wait-for-ready'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ui/shared/wait-for-ready — restart readiness poll', () => {
  it('resolves ready on the first ok answer, requesting /ready with no-store and the caller signal', async () => {
    const controller = new AbortController()
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('ok', { status: 200 }))

    await expect(waitForReady(controller.signal)).resolves.toEqual({ outcome: 'ready' })

    expect(fetchSpy).toHaveBeenCalledExactlyOnceWith('/ready', { cache: 'no-store', signal: controller.signal })
  })

  it('waits and retries after a thrown fetch and resolves ready on the next ok answer', async () => {
    vi.useFakeTimers()
    try {
      const controller = new AbortController()
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValueOnce(new Response('ok', { status: 200 }))

      const pending = waitForReady(controller.signal)

      await vi.advanceTimersByTimeAsync(0)
      expect(fetchSpy).toHaveBeenCalledTimes(1)

      await vi.advanceTimersByTimeAsync(2000)

      await expect(pending).resolves.toEqual({ outcome: 'ready' })
      expect(fetchSpy).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('resolves timeout after exactly 150 non-ok attempts spaced 2000 ms apart', async () => {
    vi.useFakeTimers()
    try {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('unavailable', { status: 503 }))

      let settled = false
      const pending = waitForReady(new AbortController().signal).then((result) => {
        settled = true
        return result
      })

      await vi.advanceTimersByTimeAsync(299_999)
      expect(fetchSpy).toHaveBeenCalledTimes(150)
      expect(settled).toBe(false)

      await vi.advanceTimersByTimeAsync(1)
      await expect(pending).resolves.toEqual({ outcome: 'timeout' })
      expect(fetchSpy).toHaveBeenCalledTimes(150)
    } finally {
      vi.useRealTimers()
    }
  })

  it('ends the wait promptly on abort and never issues a second fetch', async () => {
    vi.useFakeTimers()
    try {
      const controller = new AbortController()
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('unavailable', { status: 503 }))

      const pending = waitForReady(controller.signal)

      await vi.advanceTimersByTimeAsync(0)
      expect(fetchSpy).toHaveBeenCalledTimes(1)

      controller.abort()
      await vi.advanceTimersByTimeAsync(0)

      await expect(pending).resolves.toEqual({ outcome: 'aborted' })

      await vi.advanceTimersByTimeAsync(1000)
      expect(fetchSpy).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('resolves aborted promptly when an in-flight fetch rejects on abort, without a second fetch', async () => {
    vi.useFakeTimers()
    try {
      const controller = new AbortController()
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
        () =>
          new Promise((_resolve, reject) => {
            controller.signal.addEventListener(
              'abort',
              () => reject(new DOMException('This operation was aborted', 'AbortError')),
              { once: true },
            )
          }),
      )

      const pending = waitForReady(controller.signal)

      await vi.advanceTimersByTimeAsync(0)
      expect(fetchSpy).toHaveBeenCalledTimes(1)

      controller.abort()
      await vi.advanceTimersByTimeAsync(0)

      await expect(pending).resolves.toEqual({ outcome: 'aborted' })
      expect(fetchSpy).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

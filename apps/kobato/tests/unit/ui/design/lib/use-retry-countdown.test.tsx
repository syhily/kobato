// @vitest-environment happy-dom
import { renderHook, type RenderHookResult } from '@testing-library/react'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useRetryCountdown } from '@/ui/design/lib/use-retry-countdown'

interface CountdownProps {
  at: number | null
}

function renderCountdown(at: number | null): RenderHookResult<number | null, CountdownProps> {
  return renderHook<number | null, CountdownProps>(({ at: retryAt }) => useRetryCountdown(retryAt), {
    initialProps: { at },
  })
}

describe('ui/lib/use-retry-countdown', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns null without a retry deadline', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T12:00:00Z'))
    const { result } = renderCountdown(null)
    expect(result.current).toBeNull()
  })

  it('computes the countdown when a deadline arrives and clamps at zero', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T12:00:00Z'))
    const { result, rerender } = renderCountdown(null)

    rerender({ at: Date.now() + 3000 })
    act(() => {
      vi.advanceTimersByTime(0)
    })
    expect(result.current).toBe(3)

    rerender({ at: Date.now() + 2500 })
    act(() => {
      vi.advanceTimersByTime(0)
    })
    expect(result.current).toBe(3)

    rerender({ at: Date.now() - 1000 })
    act(() => {
      vi.advanceTimersByTime(0)
    })
    expect(result.current).toBe(0)
  })

  it('ticks once per second while a countdown is active', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T12:00:00Z'))
    const retryAt = Date.now() + 5000
    const { result } = renderCountdown(retryAt)
    expect(result.current).toBe(5)

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(result.current).toBe(4)

    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(result.current).toBe(1)
  })

  it('stops re-rendering once the countdown reaches zero', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T12:00:00Z'))
    let renders = 0
    const retryAt = Date.now() + 2000
    const { result } = renderHook(() => {
      renders += 1
      return useRetryCountdown(retryAt)
    })
    expect(result.current).toBe(2)

    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(result.current).toBe(0)
    const rendersAtZero = renders

    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(result.current).toBe(0)
    expect(renders).toBe(rendersAtZero)
  })

  it('stops ticking once the deadline is cleared', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T12:00:00Z'))
    const { result, rerender } = renderCountdown(Date.now() + 3000)
    expect(result.current).toBe(3)

    rerender({ at: null })
    expect(result.current).toBeNull()

    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(result.current).toBeNull()
  })
})

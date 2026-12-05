// @vitest-environment happy-dom

import type { RealtimeEvent } from '@kobato/api/contracts/admin/analytics'

import { renderHook, waitFor } from '@testing-library/react'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { describe, expect, it } from 'vitest'

import { useEventStream } from '@/ui/analytics/use-event-stream'

interface EventStreamIterator extends AsyncIterator<RealtimeEvent[]> {
  closed: boolean
  [Symbol.asyncIterator](): EventStreamIterator
}

function makeEvent(ts: string, path: string): RealtimeEvent {
  return { ts, path, country: null, city: null, browser: null, os: null, deviceType: null, isBot: false }
}

function iteratorOf(batches: RealtimeEvent[][]): EventStreamIterator {
  let index = 0
  const iterator: EventStreamIterator = {
    closed: false,
    async next(): Promise<IteratorResult<RealtimeEvent[]>> {
      if (index >= batches.length) {
        return new Promise(() => undefined)
      }
      return { done: false, value: batches[index++]! }
    },
    async return(): Promise<IteratorResult<RealtimeEvent[]>> {
      iterator.closed = true
      return { done: true, value: undefined }
    },
    [Symbol.asyncIterator]() {
      return iterator
    },
  }
  return iterator
}

describe('useEventStream', () => {
  it('dedupes the resent tail and keeps distinct events that share a timestamp', async () => {
    const e1 = makeEvent('2026-08-01T00:00:01.000Z', '/a')
    const e2 = makeEvent('2026-08-01T00:00:01.000Z', '/b')
    const e3 = makeEvent('2026-08-01T00:00:02.000Z', '/c')
    installStubKobato({
      'admin.analytics.events': () =>
        iteratorOf([
          [e1, e2],
          [e2, e3],
        ]),
    })
    const { result } = renderHook(() => useEventStream({ bufferSize: 10 }))

    await waitFor(() => expect(result.current.events).toEqual([e1, e2, e3]))
    expect(result.current.state).toBe('live')
  })

  it('advances the since watermark and closes the old iterator on resubscribe', async () => {
    const first = iteratorOf([
      [makeEvent('2026-08-01T00:00:01.000Z', '/a')],
      [makeEvent('2026-08-01T00:00:01.000Z', '/a'), makeEvent('2026-08-01T00:00:02.000Z', '/b')],
    ])
    const second = iteratorOf([])
    const streams = [first, second]
    const stub = installStubKobato({ 'admin.analytics.events': () => streams.shift() ?? iteratorOf([]) })
    const { result, rerender } = renderHook(({ enabled }) => useEventStream({ bufferSize: 10, enabled }), {
      initialProps: { enabled: true },
    })
    await waitFor(() => expect(result.current.events).toHaveLength(2))

    rerender({ enabled: false })
    await waitFor(() => expect(first.closed).toBe(true))
    rerender({ enabled: true })
    await waitFor(() => expect(stub.callsFor('admin.analytics.events')).toHaveLength(2))
    expect(stub.callsFor('admin.analytics.events')[1]).toEqual({ since: '2026-08-01T00:00:02.000Z' })
  })
})

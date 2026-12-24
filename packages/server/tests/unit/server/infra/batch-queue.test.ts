import { BatchQueue, CounterBatchQueue, replayDeadLetter, writeDeadLetter } from '@kobato/server/infra/batch-queue'
import { getLifecycleContainer } from '@kobato/server/infra/lifecycle'
import { clearCapturedLogs, capturedLogs, getLogger } from '@kobato/server/infra/logger'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import z from 'zod'

const dlSchema = z.object({ id: z.string().trim() })
const testLog = getLogger('test.batch.queue')

const batchers: Array<{ dispose(): void }> = []
function track<T extends { dispose(): void }>(item: T): T {
  batchers.push(item)
  return item
}

afterEach(() => {
  for (const b of batchers.splice(0)) {
    b.dispose()
  }
  vi.useRealTimers()
  vi.restoreAllMocks()
})

beforeEach(() => {
  clearCapturedLogs()
})

describe('BatchQueue — buffering, thresholds, concurrency and pause/drain', () => {
  it('flushes once at threshold without reaching into lifecycle shutdown hooks', async () => {
    const hooksBefore = getLifecycleContainer().hooks.length
    const written: string[][] = []
    const queue = track(
      new BatchQueue<string, string>(
        { flushIntervalMs: 60_000, flushThreshold: 3 },
        'test.batch',
        () => 'writer',
        (_w, items) => {
          written.push(items)
        },
        async () => ({ committed: 0, deadLettered: 0 }),
      ),
    )
    expect(getLifecycleContainer().hooks.length).toBe(hooksBefore)
    queue.push('a')
    queue.push('b')
    expect(written).toEqual([])
    queue.push('c')
    await vi.waitFor(() => {
      expect(written).toEqual([['a', 'b', 'c']])
    })
  })

  it('pause holds incoming items and timer while draining prior buffer; drain() flushes even while paused', async () => {
    vi.useFakeTimers()
    const written: string[][] = []
    const queue = track(
      new BatchQueue<string, null>(
        { flushIntervalMs: 1_000, flushThreshold: 100 },
        'test.batch',
        () => null,
        (_w, items) => {
          written.push(items)
        },
        async () => ({ committed: 0, deadLettered: 0 }),
      ),
    )
    queue.push('a')
    await queue.pause()
    queue.push('b')
    expect(await queue.flush()).toEqual({ committed: 0, deadLettered: 0 })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(written).toEqual([['a']])

    expect(await queue.drain()).toEqual({ committed: 1, deadLettered: 0 })
    expect(written).toEqual([['a'], ['b']])
    queue.resume()
  })

  it('coalesces concurrent flushes and drains stragglers pushed while a flush is in flight', async () => {
    const written: string[][] = []
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const queue = track(
      new BatchQueue<string, null>(
        { flushIntervalMs: 60_000, flushThreshold: 100 },
        'test.batch',
        () => null,
        async (_w, items) => {
          written.push(items)
          await gate
        },
        async () => ({ committed: 0, deadLettered: 0 }),
      ),
    )
    queue.push('1')
    const first = queue.flush()
    queue.push('2')
    const second = queue.flush()
    release()
    expect(await second).toEqual(await first)
    expect(written).toEqual([['1'], ['2']])
  })

  it('drops overflow beyond maxBufferSize with a single warn burst', () => {
    const queue = track(
      new BatchQueue<number, null>(
        { flushIntervalMs: 60_000, flushThreshold: 100, maxBufferSize: 3 },
        'test.overflow',
        () => null,
        () => undefined,
        async () => ({ committed: 0, deadLettered: 0 }),
      ),
    )
    for (let i = 0; i < 10; i++) {
      queue.push(i)
    }
    const warns = capturedLogs().filter((e) => e.msg === 'insert batcher buffer full; dropping incoming events')
    expect(warns).toHaveLength(1)
  })

  it('re-arms timer after write failure so remaining items are retried', async () => {
    vi.useFakeTimers()
    const written: string[][] = []
    let fail = true
    const queue = track(
      new BatchQueue<string, null>(
        { flushIntervalMs: 1_000, flushThreshold: 10 },
        'test.retry',
        () => null,
        (_w, items) => {
          if (fail) {
            fail = false
            throw new Error('disk down')
          }
          written.push(items)
        },
        async (items) => ({ committed: 0, deadLettered: items.length }),
      ),
    )
    queue.push('x')
    await vi.advanceTimersByTimeAsync(1_000)
    expect(written).toEqual([])
    queue.push('y')
    await vi.advanceTimersByTimeAsync(1_000)
    expect(written).toEqual([['y']])
  })
})

describe('CounterBatchQueue — map deltas and failed-batch restoration', () => {
  it('aggregates deltas by key and restores counts on failure for retry', async () => {
    vi.useFakeTimers()
    const batches: Array<Map<string, number>> = []
    let fail = true
    const queue = track(
      new CounterBatchQueue({ flushIntervalMs: 1_000, flushThreshold: 50 }, 'test.counter', (counts) => {
        if (fail) {
          throw new Error('db locked')
        }
        batches.push(new Map(counts))
      }),
    )
    queue.increment('post:1')
    queue.increment('post:1')
    expect(queue.pendingDelta('post:1')).toBe(2)
    await queue.flush()
    expect(queue.pendingDelta('post:1')).toBe(2)

    fail = false
    await queue.flush()
    expect(batches).toEqual([new Map([['post:1', 2]])])
    expect(queue.pendingDelta('post:1')).toBe(0)
  })
})

describe('dead-letter serialization & replay', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'batch-queue-dl-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('round-trips valid records, counts malformed lines and truncates on success', async () => {
    const path = join(dir, 'dl.jsonl')
    await writeDeadLetter(
      [{ id: 'a' }],
      (items) => items.map((i) => JSON.stringify(i)).join('\n') + '\n',
      path,
      testLog,
    )
    await writeDeadLetter([1], () => 'not-json\n' + JSON.stringify({ id: 'b' }) + '\n', path, testLog)
    const replayed: Array<{ id: string }> = []
    const result = await replayDeadLetter(
      path,
      dlSchema,
      (items) => {
        replayed.push(...items)
      },
      testLog,
    )
    expect(result).toEqual({ replayed: 2, failed: 1 })
    expect(replayed).toEqual([{ id: 'a' }, { id: 'b' }])
    expect(readFileSync(path, 'utf8')).toBe('')
  })
})

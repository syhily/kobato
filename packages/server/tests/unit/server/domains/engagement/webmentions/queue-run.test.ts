import type { Logger } from '@kobato/server/infra/logger'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { runDueRows, webmentionBackoffMs } from '@kobato/server/domains/engagement/webmentions/queue-run'
import { describe, expect, it, vi } from 'vitest'

function stubLog(): { logger: Logger; warn: ReturnType<typeof vi.fn> } {
  const warn = vi.fn()
  return { logger: testFixture<Logger>({ warn }), warn }
}

describe('runDueRows', () => {
  it('handles every picked row in order and returns the picked count', async () => {
    const handled: number[] = []
    const { logger: log, warn } = stubLog()
    const processed = await runDueRows({
      pick: () => Promise.resolve([{ id: 1 }, { id: 2 }, { id: 3 }]),
      handleRow: (row) => {
        handled.push(row.id)
        return Promise.resolve()
      },
      log,
      rowThrewMessage: 'row threw',
    })

    expect(handled).toEqual([1, 2, 3])
    expect(processed).toBe(3)
    expect(warn).not.toHaveBeenCalled()
  })

  it('isolates a throwing row: later rows still run, count still returned', async () => {
    const handled: number[] = []
    const { logger: log, warn } = stubLog()
    const processed = await runDueRows<{ id: number }>({
      pick: () => Promise.resolve([{ id: 1 }, { id: 2 }, { id: 3 }]),
      handleRow: (row) => {
        if (row.id === 2) {
          return Promise.reject(new Error('boom'))
        }
        handled.push(row.id)
        return Promise.resolve()
      },
      log,
      rowThrewMessage: 'Webmention test row processing threw',
    })

    expect(handled).toEqual([1, 3])
    expect(processed).toBe(3)
    expect(warn).toHaveBeenCalledWith('Webmention test row processing threw', { id: 2, error: 'Error: boom' })
  })

  it('runs onRowError with the row and error after the warn line', async () => {
    const order: string[] = []
    const { logger: log } = stubLog()
    log.warn = vi.fn(() => order.push('warn'))
    const onRowError = vi.fn(async (row: { id: number }) => {
      order.push(`recover:${row.id}`)
    })

    await runDueRows({
      pick: () => Promise.resolve([{ id: 7 }, { id: 8 }]),
      handleRow: (row) => Promise.reject(new Error(`nope ${row.id}`)),
      log,
      rowThrewMessage: 'row threw',
      onRowError,
    })

    expect(order).toEqual(['warn', 'recover:7', 'warn', 'recover:8'])
    expect(onRowError).toHaveBeenCalledTimes(2)
    expect(onRowError).toHaveBeenNthCalledWith(1, { id: 7 }, new Error('nope 7'))
    expect(onRowError).toHaveBeenNthCalledWith(2, { id: 8 }, new Error('nope 8'))
  })

  it('does not isolate a failing pick — a picker throw kills the batch', async () => {
    const handleRow = vi.fn()

    await expect(
      runDueRows({
        pick: () => Promise.reject(new Error('db down')),
        handleRow,
        log: stubLog().logger,
        rowThrewMessage: 'row threw',
      }),
    ).rejects.toThrow('db down')
    expect(handleRow).not.toHaveBeenCalled()
  })
})

describe('webmentionBackoffMs', () => {
  it('doubles per attempt from the one-minute base (attempts already incremented)', () => {
    expect(webmentionBackoffMs(1)).toBe(120_000)
    expect(webmentionBackoffMs(2)).toBe(240_000)
    expect(webmentionBackoffMs(3)).toBe(480_000)
  })

  it('caps at twelve hours', () => {
    expect(webmentionBackoffMs(20)).toBe(12 * 3_600_000)
    expect(webmentionBackoffMs(100)).toBe(12 * 3_600_000)
  })
})

import type z from 'zod'

import { toJsonSafe } from '@kobato/server/infra/json'
import { getLogger, type Logger } from '@kobato/server/infra/logger'
import { appendFile, readFile, rename, writeFile } from 'node:fs/promises'

export interface BatchQueueOptions {
  flushIntervalMs: number
  flushThreshold: number
  maxBufferSize?: number
}

export const DEFAULT_MAX_BUFFER_SIZE = 10_000

export interface FlushResult {
  committed: number
  deadLettered: number
}

const EMPTY_FLUSH: FlushResult = { committed: 0, deadLettered: 0 }

interface DrainStrategy<Batch, Result> {
  takePending(): Batch | null
  writePending(batch: Batch): Result | Promise<Result>
  onWriteFailed(batch: Batch, error: unknown): Result | Promise<Result>
}

class DrainLoop<Batch, Result> {
  private timer: NodeJS.Timeout | null = null
  private flushing: Promise<Result> | null = null
  private paused = false
  protected readonly log: Logger

  constructor(
    private readonly flushIntervalMs: number,
    scope: string,
    private readonly emptyResult: Result,
    private readonly strategy: DrainStrategy<Batch, Result>,
  ) {
    this.log = getLogger(scope)
  }

  stopTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  dispose(): void {
    this.stopTimer()
    this.strategy.takePending()
  }

  armFlushTimer(): void {
    if (this.paused) {
      return
    }
    if (this.timer === null) {
      this.timer = setTimeout(() => {
        this.timer = null
        void this.flush()
      }, this.flushIntervalMs)
      this.timer.unref()
    }
  }

  async pause(): Promise<void> {
    if (this.paused) {
      return
    }
    this.paused = true
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    if (this.flushing !== null) {
      await this.flushing
    }
    await this.drainLoop()
  }

  resume(): void {
    if (!this.paused) {
      return
    }
    this.paused = false
    void this.flush()
  }

  async flush(): Promise<Result> {
    if (this.paused) {
      return this.emptyResult
    }
    return this.drainLoop()
  }

  async drain(): Promise<Result> {
    return this.drainLoop()
  }

  settle(): Promise<Result> {
    return (this.flushing ?? Promise.resolve(this.emptyResult)).catch(() => this.emptyResult)
  }

  private async drainLoop(): Promise<Result> {
    if (this.flushing) {
      return this.flushing
    }
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    const pending = this.strategy.takePending()
    if (pending === null) {
      return this.emptyResult
    }
    this.flushing = (async () => {
      let current: Batch = pending
      try {
        for (;;) {
          let result: Result
          try {
            result = await this.strategy.writePending(current)
          } catch (error) {
            const failed = await this.strategy.onWriteFailed(current, error)
            this.armFlushTimer()
            return failed
          }
          const more = this.strategy.takePending()
          if (more === null) {
            return result
          }
          current = more
        }
      } finally {
        this.flushing = null
      }
    })()
    return this.flushing
  }
}

export class BatchQueue<T, W = unknown> implements DrainStrategy<T[], FlushResult> {
  private readonly loop: DrainLoop<T[], FlushResult>
  private buffer: T[] = []
  private readonly maxBufferSize: number
  private dropped = 0
  private overflowing = false

  private readonly log: Logger

  constructor(
    private readonly options: BatchQueueOptions,
    scope: string,
    private readonly resolveWriter: () => W,
    private readonly writeBatch: (writer: W, items: T[]) => void | Promise<void>,
    private readonly onFailure: (items: T[], error: unknown) => Promise<FlushResult>,
  ) {
    this.maxBufferSize = options.maxBufferSize ?? DEFAULT_MAX_BUFFER_SIZE
    this.log = getLogger(scope)
    this.loop = new DrainLoop<T[], FlushResult>(options.flushIntervalMs, scope, EMPTY_FLUSH, this)
  }

  takePending(): T[] | null {
    if (this.buffer.length === 0) {
      return null
    }
    const snapshot = this.buffer
    this.buffer = []
    return snapshot
  }

  writePending(items: T[]): Promise<FlushResult> {
    return Promise.resolve(this.writeBatch(this.resolveWriter(), items)).then(() => {
      this.log.debug('flushed batch', { count: items.length })
      return { committed: items.length, deadLettered: 0 }
    })
  }

  onWriteFailed(items: T[], error: unknown): Promise<FlushResult> {
    this.log.error('batch insert failed', {
      err: error instanceof Error ? error.message : String(error),
      count: items.length,
    })
    return this.onFailure(items, error)
  }

  push(item: T): void {
    if (this.buffer.length >= this.maxBufferSize) {
      this.dropped += 1
      if (!this.overflowing) {
        this.overflowing = true
        this.log.warn('insert batcher buffer full; dropping incoming events', {
          maxBufferSize: this.maxBufferSize,
          dropped: this.dropped,
        })
      }
      return
    }
    this.overflowing = false
    this.buffer.push(item)
    if (this.buffer.length >= this.options.flushThreshold) {
      void this.flush()
      return
    }
    this.loop.armFlushTimer()
  }

  ingest(items: T[]): void | Promise<void> {
    return this.writeBatch(this.resolveWriter(), items)
  }

  flush(): Promise<FlushResult> {
    return this.loop.flush()
  }

  drain(): Promise<FlushResult> {
    return this.loop.drain()
  }

  pause(): Promise<void> {
    return this.loop.pause()
  }

  resume(): void {
    this.loop.resume()
  }

  settle(): Promise<FlushResult> {
    return this.loop.settle()
  }

  dispose(): void {
    this.loop.dispose()
  }

  stopTimer(): void {
    this.loop.stopTimer()
  }
}

export class CounterBatchQueue {
  private readonly loop: DrainLoop<Map<string, number>, void>
  private buffer = new Map<string, number>()
  private readonly log: Logger

  constructor(
    private readonly options: BatchQueueOptions,
    scope: string,
    writeCounts: (counts: Map<string, number>) => void | Promise<void>,
  ) {
    this.log = getLogger(scope)
    this.loop = new DrainLoop<Map<string, number>, void>(options.flushIntervalMs, scope, undefined, {
      takePending: () => {
        if (this.buffer.size === 0) {
          return null
        }
        const snapshot = this.buffer
        this.buffer = new Map()
        return snapshot
      },
      writePending: async (pending) => {
        await writeCounts(pending)
        this.log.debug('flushed counters', { keys: pending.size })
      },
      onWriteFailed: (pending, error) => {
        this.log.error('counter flush failed; counts retry with the next batch', {
          err: error instanceof Error ? error.message : String(error),
          keys: pending.size,
        })
        for (const [key, count] of pending) {
          this.buffer.set(key, (this.buffer.get(key) ?? 0) + count)
        }
        this.loop.armFlushTimer()
      },
    })
  }

  increment(key: string): void {
    const next = (this.buffer.get(key) ?? 0) + 1
    this.buffer.set(key, next)
    if (next >= this.options.flushThreshold) {
      void this.flush()
      return
    }
    this.loop.armFlushTimer()
  }

  pendingDelta(key: string): number {
    return this.buffer.get(key) ?? 0
  }

  flush(): Promise<void> {
    return this.loop.flush()
  }

  drain(): Promise<void> {
    return this.loop.drain()
  }

  pause(): Promise<void> {
    return this.loop.pause()
  }

  resume(): void {
    this.loop.resume()
  }

  settle(): Promise<void> {
    return this.loop.settle()
  }

  dispose(): void {
    if (this.buffer.size > 0) {
      this.log.warn('counter batcher dropped with unflushed counts', { keys: this.buffer.size })
    }
    this.loop.dispose()
  }

  stopTimer(): void {
    this.loop.dispose()
  }
}

export function serializeDeadLetterJsonLines(events: unknown[]): string {
  return events.map((event) => JSON.stringify(toJsonSafe(event))).join('\n') + '\n'
}

function deserializeDeadLetterJsonLine<T>(line: string, schema: z.ZodType<T>): T | null {
  try {
    const result = schema.safeParse(JSON.parse(line))
    return result.success ? result.data : null
  } catch {
    return null
  }
}

export async function writeDeadLetter<T>(
  events: T[],
  serialize: (events: T[]) => string,
  path: string,
  log: Logger,
): Promise<void> {
  try {
    await appendFile(path, serialize(events), 'utf-8')
    log.info('wrote dead-letter batch', { path, count: events.length })
  } catch (writeErr) {
    log.error('dead-letter write also failed', {
      err: writeErr instanceof Error ? writeErr.message : String(writeErr),
      count: events.length,
    })
  }
}

export async function replayDeadLetter<T>(
  path: string,
  schema: z.ZodType<T>,
  reingest: (events: T[]) => void | Promise<void>,
  log: Logger,
): Promise<{ replayed: number; failed: number }> {
  let content: string
  try {
    content = await readFile(path, 'utf-8')
  } catch {
    log.info('no dead-letter file to replay', { path })
    return { replayed: 0, failed: 0 }
  }

  const lines = content.split('\n').filter((l) => l.trim() !== '')
  if (lines.length === 0) {
    return { replayed: 0, failed: 0 }
  }

  const events: T[] = []
  let failed = 0
  for (const line of lines) {
    const event = deserializeDeadLetterJsonLine(line, schema)
    if (event !== null) {
      events.push(event)
    } else {
      failed++
    }
  }

  let replayed = 0
  if (events.length > 0) {
    try {
      await reingest(events)
      log.info('replayed dead-letter batch', { count: events.length, path })
      const tmp = `${path}.replayed`
      await writeFile(tmp, '', 'utf-8')
      await rename(tmp, path)
      replayed = events.length
    } catch (err) {
      log.error('dead-letter replay also failed; keeping file', {
        err: err instanceof Error ? err.message : String(err),
        count: events.length,
        path,
      })
      failed += events.length
    }
  }

  return { replayed, failed }
}

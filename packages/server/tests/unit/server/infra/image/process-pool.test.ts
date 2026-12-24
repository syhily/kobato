import type { Worker } from 'node:worker_threads'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { WorkerPool, getProcessPool, stopProcessPool, __setWorkerFactory, __resetWorkerFactory } =
  await import('../../../../../src/infra/image/process-pool')
const { __installDevHostStateForTests, __resetDevHostStateForTests } =
  await import('../../../../../src/infra/dev-host-state')

class FakeWorker extends EventEmitter {
  posted: Array<{ id: number; type: string; input: unknown }> = []
  terminated = false
  postMessage(msg: { id: number; type: string; input: unknown }) {
    this.posted.push(msg)
  }
  async terminate() {
    this.terminated = true
    return 0
  }
}

function createFakeWorker(): Worker {
  return unsafeCast<Worker>(new FakeWorker())
}

function workersOf(
  pool: InstanceType<typeof WorkerPool>,
): Array<{ worker: FakeWorker; busy: boolean; currentJobId: number | null }> {
  return unsafeCast<{ workers: Array<{ worker: FakeWorker; busy: boolean; currentJobId: number | null }> }>(pool)
    .workers
}

describe('WorkerPool', () => {
  beforeEach(() => {
    __setWorkerFactory(createFakeWorker)
  })

  afterEach(() => {
    __resetWorkerFactory()
  })

  it('starts the configured number of workers and reports stats', async () => {
    const pool = new WorkerPool(2, createFakeWorker)
    await pool.start()
    expect(pool.stats().size).toBe(2)
    expect(pool.stats().idle).toBe(2)
    expect(pool.stats().queued).toBe(0)
    await pool.stop()
  })

  it('idempotently starts', async () => {
    const pool = new WorkerPool(1, createFakeWorker)
    await pool.start()
    await pool.start()
    expect(pool.stats().size).toBe(1)
    await pool.stop()
  })

  it('processes an image and resolves with buffered result', async () => {
    const pool = new WorkerPool(1, createFakeWorker)
    await pool.start()
    const worker = workersOf(pool)[0].worker

    const promise = pool.process({ buffer: Buffer.from('input'), jpegQuality: 80 })
    const request = worker.posted[0]
    worker.emit('message', {
      type: 'process:result',
      id: request.id,
      ok: true,
      result: { buffer: new Uint8Array([1, 2, 3]), width: 100, height: 100 },
    })
    const result = await promise
    expect(Buffer.isBuffer(result.buffer)).toBe(true)
    expect(result.width).toBe(100)
    await pool.stop()
  })

  it('queues jobs when all workers are busy', async () => {
    const pool = new WorkerPool(1, createFakeWorker)
    await pool.start()
    const poolWorker = workersOf(pool)[0]

    const p1 = pool.process({ buffer: Buffer.from('a'), jpegQuality: 80 })
    const request1 = poolWorker.worker.posted[0]
    expect(poolWorker.worker.posted.length).toBe(1)

    poolWorker.busy = true
    const p2 = pool.process({ buffer: Buffer.from('b'), jpegQuality: 80 })
    expect(pool.stats().queued).toBe(1)

    poolWorker.worker.emit('message', {
      type: 'process:result',
      id: request1.id,
      ok: true,
      result: { buffer: Buffer.from('out1'), width: 1, height: 1 },
    })
    await p1

    const request2 = poolWorker.worker.posted[1]
    poolWorker.worker.emit('message', {
      type: 'process:result',
      id: request2.id,
      ok: true,
      result: { buffer: Buffer.from('out2'), width: 2, height: 2 },
    })
    await p2
    await pool.stop()
  })

  it('rejects with a DomainError when the worker reports one', async () => {
    const pool = new WorkerPool(1, createFakeWorker)
    await pool.start()
    const worker = workersOf(pool)[0].worker
    const promise = pool.process({ buffer: Buffer.from('x'), jpegQuality: 80 })
    const request = worker.posted[0]
    worker.emit('message', {
      type: 'process:result',
      id: request.id,
      ok: false,
      error: { name: 'DomainError', code: 'BAD_REQUEST', message: 'bad' },
    })
    await expect(promise).rejects.toThrow('bad')
    await pool.stop()
  })

  it('rejects queued and pending jobs when stopped', async () => {
    const pool = new WorkerPool(1, createFakeWorker)
    await pool.start()
    workersOf(pool)[0].busy = true
    const promise = pool.process({ buffer: Buffer.from('x'), jpegQuality: 80 })
    await pool.stop()
    await expect(promise).rejects.toThrow('process pool is shutting down')
  })

  it('rejects new process calls after stop', async () => {
    const pool = new WorkerPool(1, createFakeWorker)
    await pool.start()
    await pool.stop()
    await expect(pool.process({ buffer: Buffer.from('x'), jpegQuality: 80 })).rejects.toThrow('has been stopped')
  })

  it('handles worker errors while a job is in flight', async () => {
    const pool = new WorkerPool(1, createFakeWorker)
    await pool.start()
    const poolWorker = workersOf(pool)[0]
    const worker = poolWorker.worker
    const promise = pool.process({ buffer: Buffer.from('x'), jpegQuality: 80 })
    const request = worker.posted[0]
    expect(poolWorker.currentJobId).toBe(request.id)
    worker.emit('error', new Error('worker died'))
    await expect(promise).rejects.toThrow('worker died')
    expect(poolWorker.busy).toBe(false)
    await pool.stop()
  })

  it('replaces a worker that exits and rejects its in-flight job', async () => {
    const pool = new WorkerPool(1, createFakeWorker)
    await pool.start()
    const deadWorker = workersOf(pool)[0].worker

    const crashed = pool.process({ buffer: Buffer.from('x'), jpegQuality: 80 })
    deadWorker.emit('exit', 1)
    await expect(crashed).rejects.toThrow('process worker exited with code 1')

    expect(pool.stats().size).toBe(1)
    expect(pool.stats().idle).toBe(1)
    const replacement = workersOf(pool)[0].worker
    expect(replacement).not.toBe(deadWorker)

    const promise = pool.process({ buffer: Buffer.from('y'), jpegQuality: 80 })
    const request = replacement.posted[0]
    replacement.emit('message', {
      type: 'process:result',
      id: request.id,
      ok: true,
      result: { buffer: Buffer.from('out'), width: 1, height: 1 },
    })
    await promise
    await pool.stop()
  })

  it('dispatches queued jobs to the replacement after a worker exits', async () => {
    const pool = new WorkerPool(1, createFakeWorker)
    await pool.start()
    const poolWorker = workersOf(pool)[0]
    const deadWorker = poolWorker.worker

    const crashed = pool.process({ buffer: Buffer.from('a'), jpegQuality: 80 })
    const request1 = deadWorker.posted[0]

    poolWorker.busy = true
    const queued = pool.process({ buffer: Buffer.from('b'), jpegQuality: 80 })
    expect(pool.stats().queued).toBe(1)

    deadWorker.emit('exit', 1)
    await expect(crashed).rejects.toThrow('process worker exited with code 1')

    const replacement = workersOf(pool)[0].worker
    expect(replacement).not.toBe(deadWorker)
    expect(pool.stats().queued).toBe(0)
    expect(replacement.posted.length).toBe(1)
    expect(replacement.posted[0].id).not.toBe(request1.id)

    replacement.emit('message', {
      type: 'process:result',
      id: replacement.posted[0].id,
      ok: true,
      result: { buffer: Buffer.from('out'), width: 2, height: 2 },
    })
    await queued
    await pool.stop()
  })

  it('never dispatches to a dead worker after an error', async () => {
    const pool = new WorkerPool(1, createFakeWorker)
    await pool.start()
    const deadWorker = workersOf(pool)[0].worker

    const crashed = pool.process({ buffer: Buffer.from('x'), jpegQuality: 80 })
    deadWorker.emit('error', new Error('worker died'))
    await expect(crashed).rejects.toThrow('worker died')

    const postedBefore = deadWorker.posted.length
    const replacement = workersOf(pool)[0].worker
    expect(replacement).not.toBe(deadWorker)
    const promise = pool.process({ buffer: Buffer.from('y'), jpegQuality: 80 })
    expect(deadWorker.posted.length).toBe(postedBefore)
    expect(replacement.posted.length).toBe(1)

    replacement.emit('message', {
      type: 'process:result',
      id: replacement.posted[0].id,
      ok: true,
      result: { buffer: Buffer.from('out'), width: 1, height: 1 },
    })
    await promise
    await pool.stop()
  })

  it('rejects a job that exceeds the timeout and recycles its worker', async () => {
    const pool = new WorkerPool(1, createFakeWorker, 50)
    await pool.start()
    const stuckWorker = workersOf(pool)[0].worker

    const promise = pool.process({ buffer: Buffer.from('x'), jpegQuality: 80 })
    await expect(promise).rejects.toThrow('process job timed out after 50ms')
    expect(stuckWorker.terminated).toBe(true)

    expect(pool.stats().size).toBe(1)
    const replacement = workersOf(pool)[0].worker
    expect(replacement).not.toBe(stuckWorker)
    const next = pool.process({ buffer: Buffer.from('y'), jpegQuality: 80 })
    replacement.emit('message', {
      type: 'process:result',
      id: replacement.posted[0].id,
      ok: true,
      result: { buffer: Buffer.from('out'), width: 1, height: 1 },
    })
    await next
    await pool.stop()
  })

  it('ignores an exit event from an already-retired worker', async () => {
    const pool = new WorkerPool(1, createFakeWorker)
    await pool.start()
    const deadWorker = workersOf(pool)[0].worker

    deadWorker.emit('error', new Error('worker died'))
    deadWorker.emit('exit', 1)
    expect(pool.stats().size).toBe(1)
    await pool.stop()
  })

  it('ignores stale results and non-result messages', async () => {
    const pool = new WorkerPool(1, createFakeWorker)
    await pool.start()
    const worker = workersOf(pool)[0].worker
    worker.emit('message', { type: 'unknown' })
    worker.emit('message', { type: 'process:result', id: 99999, ok: true, result: {} })
    await pool.stop()
  })
})

describe('process-pool singleton', () => {
  beforeEach(() => {
    __setWorkerFactory(createFakeWorker)
  })

  afterEach(async () => {
    await stopProcessPool()
    __resetWorkerFactory()
    __resetDevHostStateForTests()
    vi.resetModules()
  })

  it('returns a memoised pool', async () => {
    const pool1 = await getProcessPool()
    const pool2 = await getProcessPool()
    expect(pool1).toBe(pool2)
    await stopProcessPool()
  })

  it('a re-evaluated module under the dev host stops the previous evaluation’s pool instead of stranding its workers', async () => {
    __installDevHostStateForTests()
    vi.resetModules()
    const first = await import('../../../../../src/infra/image/process-pool')
    first.__setWorkerFactory(createFakeWorker)
    const previous = await first.getProcessPool()
    const previousWorkers = [...workersOf(previous)]
    expect(previousWorkers.length).toBeGreaterThan(0)

    vi.resetModules()
    const next = await import('../../../../../src/infra/image/process-pool')
    next.__setWorkerFactory(createFakeWorker)
    const current = await next.getProcessPool()

    expect(current).not.toBe(previous)
    await vi.waitFor(() => {
      expect(previousWorkers.map((entry) => entry.worker.terminated)).toEqual(previousWorkers.map(() => true))
    })
    expect(workersOf(current).map((entry) => entry.worker.terminated)).toEqual(workersOf(current).map(() => false))
    await next.stopProcessPool()
    __resetWorkerFactory()
  })
})

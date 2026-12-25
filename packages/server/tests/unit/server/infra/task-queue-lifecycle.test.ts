import type { ManagedTaskQueue, TaskQueueToken } from '@kobato/server/infra/task-queue-registry'

import {
  disposeAllTaskQueues,
  drainAllTaskQueues,
  getTaskQueue,
  initTaskQueues,
  registerTaskQueue,
  replayTaskQueueDeadLetters,
  requireTaskQueue,
  resetTaskQueues,
} from '@kobato/server/infra/task-queue-registry'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  resetTaskQueues()
})

interface FakeQueue extends ManagedTaskQueue {
  drainMock: ReturnType<typeof vi.fn<() => Promise<void>>>
  disposeMock: ReturnType<typeof vi.fn<() => void>>
}

function fakeQueue(overrides: Partial<ManagedTaskQueue> = {}): FakeQueue {
  const drainMock = vi.fn<() => Promise<void>>().mockImplementation(async () => {
    await overrides.drain?.()
  })
  const disposeMock = vi.fn<() => void>()
  return {
    drain: drainMock,
    settle: vi.fn(async () => {
      await overrides.settle?.()
    }),
    pause: vi.fn(async () => {
      await overrides.pause?.()
    }),
    resume: vi.fn(() => overrides.resume?.()),
    dispose: disposeMock,
    stopTimer: vi.fn(() => overrides.stopTimer?.()),
    drainMock,
    disposeMock,
  }
}

describe('job-registry task queue lifecycle', () => {
  it('registers queues in the unified registry, creates instances immediately and disposes them on disposeAll', async () => {
    const name = `test-queue-${Math.random().toString(36).slice(2)}`
    const q1 = fakeQueue()
    const q2 = fakeQueue()
    const factory = vi.fn<() => ManagedTaskQueue>().mockReturnValueOnce(q1).mockReturnValue(q2)
    const token: TaskQueueToken = registerTaskQueue(name, factory)
    expect(token.current).toBe(q1)
    expect(requireTaskQueue(token)).toBe(q1)

    await disposeAllTaskQueues()
    expect(q1.disposeMock).toHaveBeenCalledOnce()
    expect(getTaskQueue(token)).toBeUndefined()
    expect(() => {
      requireTaskQueue(token)
    }).toThrow('queue is not active')

    initTaskQueues()
    expect(token.current).toBe(q2)
  })

  it('drainAllTaskQueues drains every live queue and continues past failures', async () => {
    const bad = fakeQueue({
      drain: async () => {
        throw new Error('boom')
      },
    })
    const good = fakeQueue()
    const t1: TaskQueueToken = registerTaskQueue(`bad-${Date.now()}`, () => bad)
    const t2: TaskQueueToken = registerTaskQueue(`good-${Date.now()}`, () => good)
    expect(t1.current).toBe(bad)
    expect(t2.current).toBe(good)
    await drainAllTaskQueues()
    expect(bad.drainMock).toHaveBeenCalled()
    expect(good.drainMock).toHaveBeenCalled()
  })

  it('replayTaskQueueDeadLetters runs registered replay callbacks and isolates failures', async () => {
    const replayOk = vi.fn(async () => ({ replayed: 1, failed: 0 }))
    const replayBad = vi.fn(async (): Promise<{ replayed: number; failed: number }> => {
      throw new Error('corrupt')
    })
    registerTaskQueue(`replay-bad-${Date.now()}`, () => fakeQueue(), { replayDeadLetter: replayBad })
    registerTaskQueue(`replay-ok-${Date.now()}`, () => fakeQueue(), { replayDeadLetter: replayOk })
    await replayTaskQueueDeadLetters()
    expect(replayBad).toHaveBeenCalled()
    expect(replayOk).toHaveBeenCalled()
  })
})

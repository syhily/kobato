import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('task-queue-registry')

export interface ManagedTaskQueue {
  drain(): Promise<unknown>
  settle(): Promise<unknown>
  pause(): Promise<void>
  resume(): void
  dispose(): void
  stopTimer(): void
}

interface QueueRegistration {
  name: string
  create: () => ManagedTaskQueue
  replayDeadLetter?: () => Promise<unknown>
}

const queueRegistrations = new Map<string, QueueRegistration>()
const queueTokens = new Map<string, { current: ManagedTaskQueue | undefined }>()
const taskQueues = new Set<ManagedTaskQueue>()
let queuesActive = true

interface TaskQueueRegistrationOptions {
  replayDeadLetter?: () => Promise<unknown>
}

export interface TaskQueueToken<T extends ManagedTaskQueue = ManagedTaskQueue> {
  readonly name: string
  current: T | undefined
}

export function registerTaskQueue<T extends ManagedTaskQueue>(
  name: string,
  create: () => T,
  options: TaskQueueRegistrationOptions = {},
): TaskQueueToken<T> {
  const previous = queueRegistrations.get(name)
  if (previous !== undefined) {
    const prevToken = queueTokens.get(name)
    prevToken?.current?.dispose()
    if (prevToken?.current !== undefined) {
      taskQueues.delete(prevToken.current)
    }
  }
  const token: TaskQueueToken<T> = { name, current: undefined }
  queueRegistrations.set(name, { name, create: () => create(), replayDeadLetter: options.replayDeadLetter })
  queueTokens.set(name, token)
  if (queuesActive) {
    initTaskQueues()
  }
  return token
}

export function initTaskQueues(): void {
  queuesActive = true
  for (const registration of queueRegistrations.values()) {
    const token = queueTokens.get(registration.name)
    if (token === undefined) {
      continue
    }
    token.current?.dispose()
    const instance = registration.create()
    token.current = instance
    taskQueues.add(instance)
  }
}

export function getTaskQueue<T extends ManagedTaskQueue>(token: TaskQueueToken<T>): T | undefined {
  return token.current
}

export function requireTaskQueue<T extends ManagedTaskQueue>(token: TaskQueueToken<T>): T {
  const queue = token.current
  if (queue === undefined) {
    throw new Error(`${token.name} queue is not active — task queues were not initialized`)
  }
  return queue
}

export async function drainAllTaskQueues(): Promise<void> {
  for (const queue of taskQueues) {
    try {
      await queue.drain()
    } catch (error) {
      log.warn('task queue drain failed; continuing with the rest', {
        err: error instanceof Error ? error.message : String(error),
      })
    }
  }
}

export async function pauseTaskQueues(tokens: readonly TaskQueueToken[]): Promise<void> {
  for (const token of tokens) {
    await token.current?.pause()
  }
}

export function resumeTaskQueues(tokens: readonly TaskQueueToken[]): void {
  for (const token of tokens) {
    token.current?.resume()
  }
}

function _stopTaskQueueTimers(): void {
  queuesActive = false
  for (const queue of taskQueues) {
    queue.stopTimer()
  }
}

export function resetTaskQueues(): void {
  queuesActive = true
  initTaskQueues()
}

async function settleTaskQueues(): Promise<void> {
  const pending: Promise<unknown>[] = []
  for (const queue of taskQueues) {
    pending.push(Promise.resolve(queue.settle()).catch(() => undefined))
  }
  await Promise.all(pending)
}

export async function disposeAllTaskQueues(): Promise<void> {
  queuesActive = false
  const inflight = settleTaskQueues()
  for (const queue of taskQueues) {
    queue.dispose()
  }
  taskQueues.clear()
  for (const token of queueTokens.values()) {
    token.current = undefined
  }
  await inflight
}

export async function replayTaskQueueDeadLetters(): Promise<void> {
  for (const registration of queueRegistrations.values()) {
    if (registration.replayDeadLetter === undefined) {
      continue
    }
    try {
      await registration.replayDeadLetter()
    } catch (error) {
      log.warn('dead-letter replay failed; continuing with the rest', {
        queue: registration.name,
        err: error instanceof Error ? error.message : String(error),
      })
    }
  }
}

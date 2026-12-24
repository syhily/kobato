import type { DatabaseHandle } from '@kobato/db/sqlite/database'

import { onDevHostDispose } from '@kobato/server/infra/dev-host-state'
import { getLogger } from '@kobato/server/infra/logger'

const log = getLogger('batcher-registry')

export interface BatcherControl {
  flush(): Promise<unknown>
  flushForTeardown?(): Promise<unknown>
  settle?(): Promise<unknown>
  pause?(): Promise<unknown>
  resume?(): void
  dispose?(): void
}

export interface BatcherToken<T extends BatcherControl = BatcherControl> {
  readonly name: string
  current: T | undefined
}

interface BatcherRegistration {
  readonly token: BatcherToken
  readonly init: (handle: DatabaseHandle) => BatcherControl
  readonly replayDeadLetter?: () => Promise<unknown>
}

const registrations = new Map<string, BatcherRegistration>()

onDevHostDispose('infra/db/batcher-registry', () => {
  for (const { token } of registrations.values()) {
    token.current?.dispose?.()
    token.current = undefined
  }
})

export interface RegisterBatcherOptions {
  replayDeadLetter?: () => Promise<unknown>
}

export function registerBatcher<T extends BatcherControl>(
  name: string,
  init: (handle: DatabaseHandle) => T,
  options: RegisterBatcherOptions = {},
): BatcherToken<T> {
  const previous = registrations.get(name)?.token
  if (previous !== undefined) {
    previous.current?.dispose?.()
    previous.current = undefined
  }
  const token: BatcherToken<T> = { name, current: undefined }
  const registration: BatcherRegistration = { token, init, replayDeadLetter: options.replayDeadLetter }
  registrations.set(name, registration)
  return token
}

export function getBatcher<T extends BatcherControl>(token: BatcherToken<T>): T | undefined {
  return token.current
}

export function requireBatcher<T extends BatcherControl>(token: BatcherToken<T>): T {
  const batcher = token.current
  if (batcher === undefined) {
    throw new Error(`${token.name} not initialized — call initAllBatchers(handle) first`)
  }
  return batcher
}

export function initAllBatchers(handle: DatabaseHandle): void {
  for (const { token, init } of registrations.values()) {
    token.current?.dispose?.()
    token.current = init(handle)
  }
  log.debug('batchers initialized', { count: registrations.size })
}

export async function flushAllBatchers(): Promise<void> {
  for (const { token } of registrations.values()) {
    const batcher = token.current
    if (batcher === undefined) {
      continue
    }
    try {
      if (batcher.flushForTeardown !== undefined) {
        await batcher.flushForTeardown()
      } else {
        await batcher.flush()
      }
    } catch (error) {
      log.warn('batcher flush failed; continuing with the rest', {
        batcher: token.name,
        err: error instanceof Error ? error.message : String(error),
      })
    }
  }
}

function settleInflightFlushes(): Promise<void> {
  const inflight: Promise<unknown>[] = []
  for (const { token } of registrations.values()) {
    const settle = token.current?.settle?.()
    if (settle !== undefined) {
      inflight.push(Promise.resolve(settle).catch(() => undefined))
    }
  }
  return Promise.all(inflight).then(() => undefined)
}

export function settleAllBatchers(): Promise<void> {
  return settleInflightFlushes()
}

export function resetAllBatchers(): Promise<void> {
  const inflight = settleInflightFlushes()
  for (const { token } of registrations.values()) {
    token.current?.dispose?.()
    token.current = undefined
  }
  return inflight
}

export async function replayAllDeadLetters(): Promise<void> {
  for (const { token, replayDeadLetter } of registrations.values()) {
    if (replayDeadLetter === undefined) {
      continue
    }
    try {
      await replayDeadLetter()
    } catch (error) {
      log.warn('dead-letter replay failed; continuing with the rest', {
        batcher: token.name,
        err: error instanceof Error ? error.message : String(error),
      })
    }
  }
}

import type { Mock } from 'vitest'

import { act } from '@testing-library/react'
import { expect, vi } from 'vitest'

export interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (error: Error) => void
}

export interface DeferredQueue<T> {
  caller: Mock<(input: unknown) => Promise<T>>
  shift: () => Deferred<T>
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

export function deferredQueue<T>(): DeferredQueue<T> {
  const pending: Array<Deferred<T>> = []
  const caller = vi.fn((_input: unknown) => {
    const queued = deferred<T>()
    pending.push(queued)
    return queued.promise
  })
  return {
    caller,
    shift(): Deferred<T> {
      const queued = pending.shift()
      expect(queued, 'a deferred call is queued').toBeDefined()
      return queued!
    },
  }
}

export async function settleMicrotasks(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve()
  }
}

export async function runCommand(command: () => void): Promise<void> {
  await act(async () => {
    command()
    await settleMicrotasks()
  })
}

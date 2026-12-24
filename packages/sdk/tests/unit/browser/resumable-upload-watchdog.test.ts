import {
  UPLOAD_CONTROL_REQUEST_TIMEOUT_MS,
  UPLOAD_STALL_MS,
  createResumableUpload,
  type ResumableUpload,
  type UploadState,
} from '@kobato/sdk/browser/resumable-upload'
import { createMemoryUploadStore } from '@kobato/sdk/browser/resumable-upload-store'
import {
  flush,
  headHeaders,
  HOUR_MS,
  makeFile,
  openPatch,
  setupResumableUploadTest,
} from '@kobato/sdk/tests/utils/resumable-upload-harness'
import { FakeHttpStack, installTusFakes } from '@kobato/sdk/tests/utils/tus-fakes'
import { describe, expect, it, vi } from 'vitest'

const ORIGIN = 'http://kobato.test'
const FALLBACK = 'Upload failed'

function makeStallFile(name = 'a.bin', size = 100): File {
  return makeFile(name, size, 'application/octet-stream', 1)
}

async function publish(): Promise<void> {
  await vi.advanceTimersByTimeAsync(150)
}

interface Harness {
  stack: FakeHttpStack
  controller: ResumableUpload<unknown>
  states: UploadState[]
  completeCalls: string[]
}

function makeHarness(): Harness {
  const stack = new FakeHttpStack()
  installTusFakes(stack)
  const states: UploadState[] = []
  const completeCalls: string[] = []
  const controller = createResumableUpload({
    scope: 'admin',
    kind: 'backup',
    resume: { key: 'watchdog-key', intent: { target: 'restore' } },
    store: createMemoryUploadStore(),
    create: async () => ({
      id: '00000000-0000-4000-8000-000000000042',
      uploadUrl: `${ORIGIN}/rpc/tus/admin/00000000-0000-4000-8000-000000000042`,
      chunkSize: 1_000_000,
      expiresAt: new Date(Date.now() + HOUR_MS).toISOString(),
    }),
    complete: async (id) => {
      completeCalls.push(id)
      return 'completed'
    },
    fallbackErrorMessage: FALLBACK,
    onState: (state) => {
      states.push(state)
    },
  })
  return { stack, controller, states, completeCalls }
}

setupResumableUploadTest({ origin: ORIGIN })

describe('resumable upload stall watchdog', () => {
  it('aborts and resumes a patch that shows no progress for the stall interval', async () => {
    const harness = makeHarness()
    const file = makeStallFile()
    await openPatch(harness, file)

    const patch = harness.stack.last
    patch?.emitProgress(10)
    await publish()
    expect(harness.states.at(-1)?.phase).toBe('uploading')

    await vi.advanceTimersByTimeAsync(UPLOAD_STALL_MS)
    await flush()

    const heads = harness.stack.ofMethod('HEAD')
    expect(heads).toHaveLength(2)
    expect(patch?.aborted).toBe(true)
    expect(harness.states.at(-1)).toMatchObject({ phase: 'uploading', attempt: 0, error: null })
    expect(harness.completeCalls).toHaveLength(0)
  })

  it('aborts and resumes a control request that exceeds the control timeout', async () => {
    const harness = makeHarness()
    const file = makeStallFile()
    const promise = harness.controller.start(file)
    promise.catch(() => undefined)
    await flush()
    expect(harness.stack.last?.method).toBe('HEAD')

    await vi.advanceTimersByTimeAsync(UPLOAD_CONTROL_REQUEST_TIMEOUT_MS)
    await flush()

    expect(harness.stack.ofMethod('HEAD')).toHaveLength(2)
    expect(harness.states.at(-1)).toMatchObject({ phase: 'preparing', attempt: 0, error: null })
  })

  it('ends the run as a resumable error after three restarts without an acknowledged byte', async () => {
    const harness = makeHarness()
    const file = makeStallFile()
    const promise = harness.controller.start(file)
    const rejection = expect(promise).rejects.toThrow(FALLBACK)
    await flush()

    await vi.advanceTimersByTimeAsync(UPLOAD_CONTROL_REQUEST_TIMEOUT_MS)
    await flush()
    expect(harness.states.at(-1)?.phase).toBe('preparing')

    await vi.advanceTimersByTimeAsync(UPLOAD_CONTROL_REQUEST_TIMEOUT_MS)
    await flush()
    expect(harness.states.at(-1)?.phase).toBe('preparing')

    await vi.advanceTimersByTimeAsync(UPLOAD_CONTROL_REQUEST_TIMEOUT_MS)
    await flush()

    await rejection
    expect(harness.states.at(-1)).toMatchObject({
      phase: 'error',
      attempt: 0,
      error: { message: FALLBACK, status: null, resumable: true, authRequired: false },
    })
    expect(harness.stack.ofMethod('HEAD')).toHaveLength(3)
  })

  it('resets the restart streak once a byte is acknowledged', async () => {
    const harness = makeHarness()
    const file = makeStallFile()
    await openPatch(harness, file)

    let patch = harness.stack.last
    await vi.advanceTimersByTimeAsync(UPLOAD_STALL_MS)
    await flush()
    harness.stack.last?.respond({ status: 200, headers: headHeaders(0, file.size) })
    await flush()
    patch = harness.stack.last
    patch?.respond({ status: 204, headers: headHeaders(40, file.size) })
    await flush()

    await vi.advanceTimersByTimeAsync(UPLOAD_STALL_MS)
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'uploading', sentBytes: 40, error: null })
    expect(harness.stack.ofMethod('HEAD')).toHaveLength(3)
  })

  it('keeps a newer run watchdogged while an older run terminate delete is still pending', async () => {
    const harness = makeHarness()
    const first = makeStallFile()
    const firstPromise = harness.controller.start(first)
    const firstRejection = expect(firstPromise).rejects.toThrow('upload cancelled')
    await flush()
    expect(harness.stack.last?.method).toBe('HEAD')

    const cancelled = harness.controller.cancel()
    await flush()
    const terminate = harness.stack.ofMethod('DELETE')[0]
    expect(terminate).toBeDefined()

    const second = makeStallFile('b.bin')
    const secondPromise = harness.controller.start(second)
    secondPromise.catch(() => undefined)
    await flush()
    expect(harness.stack.last?.method).toBe('HEAD')

    terminate?.respond({ status: 204, headers: {} })
    await flush()
    await cancelled
    await firstRejection

    await vi.advanceTimersByTimeAsync(UPLOAD_CONTROL_REQUEST_TIMEOUT_MS)
    await flush()
    expect(harness.stack.ofMethod('HEAD')).toHaveLength(3)

    harness.stack.last?.respond({ status: 200, headers: headHeaders(0, second.size) })
    await flush()
    expect(harness.stack.last?.method).toBe('PATCH')

    harness.stack.last?.respond({ status: 204, headers: headHeaders(second.size, second.size) })
    await flush()
    expect(harness.completeCalls).toHaveLength(1)
    expect(harness.states.at(-1)?.phase).toBe('success')
    await expect(secondPromise).resolves.toBe('completed')
  })

  it('keeps a newer run watchdogged when a retried terminate delete answers late', async () => {
    const harness = makeHarness()
    const first = makeStallFile()
    const firstPromise = harness.controller.start(first)
    const firstRejection = expect(firstPromise).rejects.toThrow('upload cancelled')
    await flush()
    expect(harness.stack.last?.method).toBe('HEAD')

    const cancelled = harness.controller.cancel()
    await flush()
    const terminate = harness.stack.ofMethod('DELETE')[0]
    expect(terminate).toBeDefined()

    terminate?.respond({ status: 500, headers: {} })
    const second = makeStallFile('b.bin')
    const secondPromise = harness.controller.start(second)
    secondPromise.catch(() => undefined)
    await flush()
    const retries = harness.stack.ofMethod('DELETE')
    expect(retries).toHaveLength(2)
    expect(harness.stack.ofMethod('HEAD')).toHaveLength(2)

    retries[1]?.respond({ status: 204, headers: {} })
    await flush()
    await cancelled
    await firstRejection

    await vi.advanceTimersByTimeAsync(UPLOAD_CONTROL_REQUEST_TIMEOUT_MS)
    await flush()
    expect(harness.stack.ofMethod('HEAD')).toHaveLength(3)

    harness.stack.last?.respond({ status: 200, headers: headHeaders(0, second.size) })
    await flush()
    expect(harness.stack.last?.method).toBe('PATCH')

    harness.stack.last?.respond({ status: 204, headers: headHeaders(second.size, second.size) })
    await flush()
    expect(harness.completeCalls).toHaveLength(1)
    expect(harness.states.at(-1)?.phase).toBe('success')
    await expect(secondPromise).resolves.toBe('completed')
  })
})

describe('resumable upload publication coalescing', () => {
  it('publishes at most ten states per second and always the final chunk value', async () => {
    const harness = makeHarness()
    const file = makeStallFile()
    await openPatch(harness, file)
    const patch = harness.stack.last

    const beforeProgress = harness.states.length
    for (let step = 1; step <= 200; step += 1) {
      patch?.emitProgress(step * 10)
      await vi.advanceTimersByTimeAsync(10)
    }
    const progressCalls = harness.states.length - beforeProgress
    expect(progressCalls).toBeLessThanOrEqual(21)
    expect(progressCalls).toBeGreaterThanOrEqual(15)

    patch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()
    expect(harness.states.at(-1)).toMatchObject({ phase: 'success', sentBytes: file.size, percent: 100 })
  })
})

describe('resumable upload stale callbacks', () => {
  it('ignores a late patch response after pause', async () => {
    const harness = makeHarness()
    const file = makeStallFile()
    await openPatch(harness, file)
    const patch = harness.stack.last
    await harness.controller.pause()
    expect(harness.states.at(-1)?.phase).toBe('paused')

    patch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()

    expect(harness.states.at(-1)).toMatchObject({ phase: 'paused', sentBytes: 0 })
    expect(harness.completeCalls).toHaveLength(0)
    expect(harness.stack.ofMethod('PATCH').every((request) => !request.sent || request.aborted)).toBe(true)
  })

  it('ignores a late patch response after resume and finishes the resumed run once', async () => {
    const harness = makeHarness()
    const file = makeStallFile()
    await openPatch(harness, file)
    const stalePatch = harness.stack.last
    await harness.controller.pause()

    await harness.controller.resume()
    await flush()

    stalePatch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()
    expect(harness.completeCalls).toHaveLength(0)
    expect(['preparing', 'uploading']).toContain(harness.states.at(-1)?.phase)

    const head = harness.stack.ofMethod('HEAD')[1]
    head?.respond({ status: 200, headers: headHeaders(0, file.size) })
    await flush()
    const patch = harness.stack.last
    patch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()

    expect(harness.completeCalls).toHaveLength(1)
    expect(harness.states.at(-1)?.phase).toBe('success')
  })

  it('ignores a late patch response after cancel and keeps the record removed', async () => {
    const harness = makeHarness()
    const file = makeStallFile()
    await openPatch(harness, file)
    const stalePatch = harness.stack.last
    const patchesBeforeCancel = harness.stack.ofMethod('PATCH').length

    const cancelled = harness.controller.cancel()
    await flush()
    harness.stack.ofMethod('DELETE')[0]?.respond({ status: 204, headers: {} })
    await cancelled

    stalePatch?.respond({ status: 204, headers: headHeaders(file.size, file.size) })
    await flush()

    expect(harness.states.at(-1)?.phase).toBe('cancelled')
    expect(harness.completeCalls).toHaveLength(0)
    expect(harness.stack.ofMethod('PATCH')).toHaveLength(patchesBeforeCancel)
  })
})

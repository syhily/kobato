// @vitest-environment happy-dom

import type { AdminImageDto } from '@kobato/api/contracts/admin/images'
import type { ResumableUpload, ResumableUploadOptions, UploadTicket } from '@kobato/sdk/browser/resumable-upload'

import { createResumableUpload } from '@kobato/sdk/browser/resumable-upload'
import {
  flush,
  headHeaders,
  HOUR_MS,
  makeFile,
  setupResumableUploadTest,
} from '@kobato/sdk/tests/utils/resumable-upload-harness'
import { FakeHttpStack, installTusFakes } from '@kobato/sdk/tests/utils/tus-fakes'
import { ORPCError } from '@orpc/server'
import { act } from '@testing-library/react'
import { renderHookWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { pageEditorFileUploader } from '@/ui/editor/page-editor-upload'

const toastMock = vi.mocked(toast)

vi.mock('sonner', () => {
  const toast = Object.assign(vi.fn(), { error: vi.fn(), warning: vi.fn(), success: vi.fn() })
  return { toast, Toaster: () => null }
})

vi.mock('@kobato/sdk/browser/resumable-upload', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@kobato/sdk/browser/resumable-upload')>()
  return { ...actual, createResumableUpload: vi.fn(actual.createResumableUpload) }
})

const createResumableUploadMock = vi.mocked(createResumableUpload)
const TICKET_ID = '00000000-0000-4000-8000-000000000001'

type ImageUploadOutput = { image: AdminImageDto }
type ImageUploadController = ResumableUpload<ImageUploadOutput>

function isImageUploadController(value: unknown): value is ImageUploadController {
  return typeof value === 'object' && value !== null && 'dispose' in value && 'subscribe' in value
}

function createdControllers(): ImageUploadController[] {
  return createResumableUploadMock.mock.results.flatMap((entry) => {
    const value: unknown = entry.value
    return isImageUploadController(value) ? [value] : []
  })
}

function requestUrl(input: RequestInfo | URL): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
}

function makeTicket(): UploadTicket {
  return {
    id: TICKET_ID,
    uploadUrl: `${location.origin}/rpc/tus/admin/${TICKET_ID}`,
    chunkSize: 64 * 1024,
    expiresAt: new Date(Date.now() + HOUR_MS).toISOString(),
  }
}

beforeEach(() => {
  createResumableUploadMock.mockClear()
  toastMock.error.mockClear()
  installStubKobato({
    'admin.uploads.create': () => makeTicket(),
    'admin.images.upload': () => ({ image: { id: 'img_1', storagePath: 'objects/abc.png' } }),
  })
})

setupResumableUploadTest({ origin: 'http://kobato.test', clearLocalStorage: true })

async function finishTransfer(stack: FakeHttpStack, size: number): Promise<void> {
  await act(async () => {
    await flush()
    stack.last?.respond({ status: 200, headers: headHeaders(0, size) })
    await flush()
    stack.last?.respond({ status: 204, headers: headHeaders(size, size) })
    await flush()
  })
}

describe('pageEditorFileUploader.useFileUpload', () => {
  it('reports isLoading and a determinate progress from the controller state', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const { result } = renderHookWithI18n(() => pageEditorFileUploader.useFileUpload('image'))
    expect(result.current.isLoading).toBe(false)
    expect(result.current.progress).toBeUndefined()

    const file = makeFile('photo.png', 10)
    let promise!: Promise<Array<{ url?: string; fileName?: string }> | undefined>
    act(() => {
      promise = result.current.upload([file], { resumeKey: 'card-1' })
    })
    await act(async () => {
      await flush()
    })
    expect(result.current.isLoading).toBe(true)
    expect(typeof result.current.progress).toBe('number')
    expect(result.current.progress).toBeLessThan(100)

    await act(async () => {
      stack.last?.respond({ status: 200, headers: headHeaders(0, 10) })
      await flush()
    })
    expect(result.current.isLoading).toBe(true)
    expect(result.current.progress).toBeLessThan(100)

    await finishTransfer(stack, 10)
    const uploaded = await promise
    expect(result.current.isLoading).toBe(false)
    expect(result.current.progress).toBe(100)
    expect(uploaded?.[0]?.url).toContain('objects/abc.png')
    expect(uploaded?.[0]?.fileName).toBe('photo.png')
  })

  it('passes the resume key through so two cards get distinct keys', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const first = renderHookWithI18n(() => pageEditorFileUploader.useFileUpload('image'))
    const second = renderHookWithI18n(() => pageEditorFileUploader.useFileUpload('image'))

    let firstPromise!: Promise<Array<{ url?: string; fileName?: string }> | undefined>
    let secondPromise!: Promise<Array<{ url?: string; fileName?: string }> | undefined>
    act(() => {
      firstPromise = first.result.current.upload([makeFile('a.png', 10)], { resumeKey: 'card-a' })
      secondPromise = second.result.current.upload([makeFile('b.png', 10)], { resumeKey: 'card-b' })
    })
    firstPromise.catch(() => undefined)
    secondPromise.catch(() => undefined)
    await act(async () => {
      await flush()
      for (const head of stack.ofMethod('HEAD')) {
        head.respond({ status: 200, headers: headHeaders(0, 10) })
      }
      await flush()
      for (const patch of stack.ofMethod('PATCH')) {
        patch.respond({ status: 204, headers: headHeaders(10, 10) })
      }
      await flush()
    })

    const keys = createResumableUploadMock.mock.calls.map(
      (call) => (call[0] as ResumableUploadOptions<unknown>).resume.key,
    )
    expect(keys[0]).toBe('card-a')
    expect(keys[1]).toBe('card-b')

    await act(async () => {
      expect(await firstPromise).toHaveLength(1)
      expect(await secondPromise).toHaveLength(1)
    })
  })

  it('gives two host instances that pass no resume key distinct stable fallback keys', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const first = renderHookWithI18n(() => pageEditorFileUploader.useFileUpload('image'))
    const second = renderHookWithI18n(() => pageEditorFileUploader.useFileUpload('image'))

    let firstPromise!: Promise<Array<{ url?: string; fileName?: string }> | undefined>
    let secondPromise!: Promise<Array<{ url?: string; fileName?: string }> | undefined>
    act(() => {
      firstPromise = first.result.current.upload([makeFile('a.png', 10)])
      secondPromise = second.result.current.upload([makeFile('b.png', 10)])
    })
    firstPromise.catch(() => undefined)
    secondPromise.catch(() => undefined)
    await act(async () => {
      await flush()
      for (const head of stack.ofMethod('HEAD')) {
        head.respond({ status: 200, headers: headHeaders(0, 10) })
      }
      await flush()
      for (const patch of stack.ofMethod('PATCH')) {
        patch.respond({ status: 204, headers: headHeaders(10, 10) })
      }
      await flush()
    })

    const keys = createResumableUploadMock.mock.calls.map(
      (call) => (call[0] as ResumableUploadOptions<unknown>).resume.key,
    )
    expect(keys[0]).toMatch(/^image:/)
    expect(keys[1]).toMatch(/^image:/)
    expect(keys[0]).not.toBe(keys[1])

    await act(async () => {
      expect(await firstPromise).toHaveLength(1)
      expect(await secondPromise).toHaveLength(1)
    })
  })

  it('uploads the given files one after another and collects upload errors', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    let completeCalls = 0
    installStubKobato({
      'admin.uploads.create': () => makeTicket(),
      'admin.images.upload': () => {
        completeCalls += 1
        if (completeCalls === 1) {
          throw new ORPCError('INTERNAL_SERVER_ERROR', { message: 'image rejected' })
        }
        return { image: { id: 'img_2', storagePath: 'objects/def.png' } }
      },
    })
    const stubFetch = globalThis.fetch
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (requestUrl(input).endsWith(TICKET_ID)) {
        return new Response(null, { status: 200, headers: headHeaders(10, 10) })
      }
      return stubFetch(input, init)
    })

    const { result } = renderHookWithI18n(() => pageEditorFileUploader.useFileUpload('image'))
    const firstFile = makeFile('one.png', 10)
    const secondFile = makeFile('two.png', 10)
    let promise!: Promise<Array<{ url?: string; fileName?: string }> | undefined>
    act(() => {
      promise = result.current.upload([firstFile, secondFile])
    })
    await finishTransfer(stack, 10)
    const uploaded = await promise
    expect(uploaded).toBeUndefined()
    expect(result.current.errors).toHaveLength(1)
    expect(result.current.errors?.[0]?.message).toBe('image rejected')
    expect(completeCalls).toBe(1)
  })

  it('collects one error for the failed file and none for the succeeded one', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    let completeCalls = 0
    installStubKobato({
      'admin.uploads.create': () => makeTicket(),
      'admin.images.upload': () => {
        completeCalls += 1
        if (completeCalls === 2) {
          throw new ORPCError('INTERNAL_SERVER_ERROR', { message: 'second rejected' })
        }
        return { image: { id: 'img_2', storagePath: 'objects/def.png' } }
      },
    })
    const stubFetch = globalThis.fetch
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (requestUrl(input).endsWith(TICKET_ID)) {
        return new Response(null, { status: 200, headers: headHeaders(10, 10) })
      }
      return stubFetch(input, init)
    })

    const { result } = renderHookWithI18n(() => pageEditorFileUploader.useFileUpload('image'))
    let promise!: Promise<Array<{ url?: string; fileName?: string }> | undefined>
    act(() => {
      promise = result.current.upload([makeFile('one.png', 10), makeFile('two.png', 10)], { resumeKey: 'card-1' })
    })
    await finishTransfer(stack, 10)
    await finishTransfer(stack, 10)
    const uploaded = await promise
    expect(uploaded).toBeUndefined()
    expect(result.current.errors).toHaveLength(1)
    expect(result.current.errors?.[0]).toBeInstanceOf(Error)
    expect(result.current.errors?.[0]?.message).toBe('second rejected')
    expect(result.current.isLoading).toBe(false)
    expect(completeCalls).toBe(2)
    expect(toastMock.error).toHaveBeenCalledTimes(1)
    expect(toastMock.error).toHaveBeenCalledWith('second rejected')
  })

  it('reports no error for a cancelled run', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const { result } = renderHookWithI18n(() => pageEditorFileUploader.useFileUpload('image'))
    let promise!: Promise<Array<{ url?: string; fileName?: string }> | undefined>
    act(() => {
      promise = result.current.upload([makeFile('gone.png', 10)], { resumeKey: 'card-cancel' })
    })
    await act(async () => {
      await flush()
    })
    const controller = createdControllers().at(-1)
    expect(controller).toBeDefined()
    act(() => {
      void controller?.cancel()
    })

    expect(result.current.isLoading).toBe(false)
    expect(result.current.errors).toEqual([])
    expect(result.current.progress).toBe(0)
    expect(toastMock.error).not.toHaveBeenCalled()
    expect(await promise).toBeUndefined()
  })

  it('follows the controllers for isLoading and the aggregate progress across a two-file batch', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const { result } = renderHookWithI18n(() => pageEditorFileUploader.useFileUpload('image'))
    expect(result.current.isLoading).toBe(false)
    expect(result.current.progress).toBeUndefined()

    let promise!: Promise<Array<{ url?: string; fileName?: string }> | undefined>
    act(() => {
      promise = result.current.upload([makeFile('a.png', 10), makeFile('b.png', 10)], { resumeKey: 'card-agg' })
    })
    await act(async () => {
      await flush()
    })
    expect(result.current.isLoading).toBe(true)
    expect(result.current.progress).toBe(0)

    await act(async () => {
      stack.last?.respond({ status: 200, headers: headHeaders(0, 10) })
      await flush()
    })
    expect(result.current.isLoading).toBe(true)
    expect(result.current.progress).toBeLessThan(50)

    await act(async () => {
      stack.last?.respond({ status: 204, headers: headHeaders(10, 10) })
      await flush()
    })
    expect(result.current.isLoading).toBe(true)
    expect(result.current.progress).toBe(50)

    await act(async () => {
      stack.last?.respond({ status: 200, headers: headHeaders(0, 10) })
      await flush()
    })
    expect(result.current.isLoading).toBe(true)
    expect(result.current.progress).toBe(50)

    await act(async () => {
      stack.last?.emitProgress(5)
      await vi.advanceTimersByTimeAsync(150)
    })
    expect(result.current.isLoading).toBe(true)
    expect(result.current.progress).toBe(75)
    expect(result.current.progress).toBeLessThan(100)

    await act(async () => {
      stack.last?.respond({ status: 204, headers: headHeaders(10, 10) })
      await flush()
    })
    const uploaded = await promise
    expect(result.current.isLoading).toBe(false)
    expect(result.current.progress).toBe(100)
    expect(uploaded).toHaveLength(2)
    expect(uploaded?.[1]?.fileName).toBe('b.png')
  })

  it('starts a second batch clean after a failed one', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    let completeCalls = 0
    installStubKobato({
      'admin.uploads.create': () => makeTicket(),
      'admin.images.upload': () => {
        completeCalls += 1
        if (completeCalls === 1) {
          throw new ORPCError('INTERNAL_SERVER_ERROR', { message: 'first rejected' })
        }
        return { image: { id: 'img_3', storagePath: 'objects/ghi.png' } }
      },
    })
    const stubFetch = globalThis.fetch
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (requestUrl(input).endsWith(TICKET_ID)) {
        return new Response(null, { status: 200, headers: headHeaders(10, 10) })
      }
      return stubFetch(input, init)
    })

    const { result } = renderHookWithI18n(() => pageEditorFileUploader.useFileUpload('image'))
    let firstPromise!: Promise<Array<{ url?: string; fileName?: string }> | undefined>
    act(() => {
      firstPromise = result.current.upload([makeFile('bad.png', 10)], { resumeKey: 'card-2' })
    })
    await finishTransfer(stack, 10)
    expect(await firstPromise).toBeUndefined()
    expect(result.current.errors).toHaveLength(1)

    let secondPromise!: Promise<Array<{ url?: string; fileName?: string }> | undefined>
    act(() => {
      secondPromise = result.current.upload([makeFile('good.png', 10)], { resumeKey: 'card-2' })
    })
    await act(async () => {
      await flush()
    })
    expect(result.current.errors).toEqual([])
    expect(result.current.isLoading).toBe(true)
    expect(result.current.progress).toBeLessThan(100)

    await finishTransfer(stack, 10)
    const uploaded = await secondPromise
    expect(result.current.errors).toEqual([])
    expect(result.current.isLoading).toBe(false)
    expect(result.current.progress).toBe(100)
    expect(uploaded?.[0]?.url).toContain('objects/ghi.png')
    expect(uploaded?.[0]?.fileName).toBe('good.png')
  })

  it('disposes every batch controller on unmount', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const { result, unmount } = renderHookWithI18n(() => pageEditorFileUploader.useFileUpload('image'))
    let promise!: Promise<Array<{ url?: string; fileName?: string }> | undefined>
    act(() => {
      promise = result.current.upload([makeFile('a.png', 10), makeFile('b.png', 10)], { resumeKey: 'card-d' })
    })
    await finishTransfer(stack, 10)
    await finishTransfer(stack, 10)
    expect(await promise).toHaveLength(2)

    const controllers = createdControllers()
    expect(controllers).toHaveLength(2)
    const disposeSpies = controllers.map((controller) => vi.spyOn(controller, 'dispose'))
    expect(disposeSpies.every((spy) => spy.mock.calls.length === 0)).toBe(true)
    unmount()
    expect(disposeSpies.every((spy) => spy.mock.calls.length === 1)).toBe(true)
  })

  it('leaves nothing running when unmounting mid-batch', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const { result, unmount } = renderHookWithI18n(() => pageEditorFileUploader.useFileUpload('image'))
    let promise!: Promise<Array<{ url?: string; fileName?: string }> | undefined>
    act(() => {
      promise = result.current.upload([makeFile('a.png', 10), makeFile('b.png', 10)], { resumeKey: 'card-e' })
    })
    await finishTransfer(stack, 10)
    expect(createResumableUploadMock.mock.results).toHaveLength(2)

    const controllers = createdControllers()
    const disposeSpies = controllers.map((controller) => vi.spyOn(controller, 'dispose'))
    unmount()
    expect(disposeSpies.every((spy) => spy.mock.calls.length === 1)).toBe(true)
    await expect(promise).resolves.toBeUndefined()
  })
})

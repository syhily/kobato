// @vitest-environment happy-dom

import type { UploadTicket } from '@kobato/sdk/browser/resumable-upload'

import { makeTranslator } from '@kobato/api/tests/utils/i18n'
import { createResumableUpload } from '@kobato/sdk/browser/resumable-upload'
import {
  flush,
  headHeaders,
  HOUR_MS,
  makeFile,
  setupResumableUploadTest,
} from '@kobato/sdk/tests/utils/resumable-upload-harness'
import { FakeHttpStack, installTusFakes } from '@kobato/sdk/tests/utils/tus-fakes'
import { act, renderHook } from '@testing-library/react'
import { clearTestToasts, toastSnapshots } from '@tests/utils/toast-probe'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useFileUpload, type UseFileUploadOptions } from '@/ui/design/lib/use-file-upload'

vi.mock('@kobato/sdk/browser/resumable-upload', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@kobato/sdk/browser/resumable-upload')>()
  return { ...actual, createResumableUpload: vi.fn(actual.createResumableUpload) }
})

const t = makeTranslator('zh-CN')
const createResumableUploadMock = vi.mocked(createResumableUpload)

const TICKET_ID = '00000000-0000-4000-8000-000000000001'

function makeTicket(): UploadTicket {
  return {
    id: TICKET_ID,
    uploadUrl: `${location.origin}/rpc/tus/admin/${TICKET_ID}`,
    chunkSize: 64 * 1024,
    expiresAt: new Date(Date.now() + HOUR_MS).toISOString(),
  }
}

interface HookOverrides {
  kind?: string
  resumeKey?: string
  fields?: Record<string, string>
  accept?: readonly string[]
  maxBytes?: number
  messages?: UseFileUploadOptions['messages']
  create?: (file: File, fields: Record<string, string>, signal: AbortSignal) => Promise<UploadTicket>
  complete?: (uploadId: string, fields: Record<string, string>) => Promise<unknown>
  onStartOver?: () => void
  onSuccess?: (body: unknown) => void | Promise<void>
  onError?: (message: string) => void
}

function hookOptions(overrides: HookOverrides = {}): UseFileUploadOptions {
  return {
    kind: overrides.kind ?? 'font',
    resumeKey: overrides.resumeKey ?? 'font:test',
    create: overrides.create ?? vi.fn(async () => makeTicket()),
    complete: overrides.complete ?? vi.fn(async () => ({ font: { id: 'f1' } })),
    t,
    fields: overrides.fields,
    accept: overrides.accept ?? ['.svg'],
    maxBytes: overrides.maxBytes ?? 100,
    messages: overrides.messages ?? {
      invalidType: { title: '文件类型错误', description: '请选择 .svg 格式的文件' },
      tooLarge: (file) => ({ title: `文件过大（${file.size} B）`, description: '大小上限为 100 B。' }),
    },
    onStartOver: overrides.onStartOver,
    onSuccess: overrides.onSuccess,
    onError: overrides.onError,
  }
}

function beginUpload(upload: (input: File | FormData) => Promise<boolean>, input: File | FormData): Promise<boolean> {
  let promise!: Promise<boolean>
  act(() => {
    promise = upload(input)
  })
  promise.catch(() => undefined)
  return promise
}

async function finishTransfer(stack: FakeHttpStack, size: number): Promise<void> {
  await act(async () => {
    await flush()
    stack.last?.respond({ status: 200, headers: headHeaders(0, size) })
    await flush()
    stack.last?.respond({ status: 204, headers: headHeaders(size, size) })
    await flush()
  })
}

beforeEach(() => {
  clearTestToasts()
  createResumableUploadMock.mockClear()
})

setupResumableUploadTest({ origin: 'http://kobato.test', clearLocalStorage: true })

describe('useFileUpload — guards', () => {
  it('rejects an invalid extension before any run starts', async () => {
    const create = vi.fn(async () => makeTicket())
    const { result } = renderHook(() => useFileUpload(hookOptions({ create })))
    expect(await act(() => result.current.upload(makeFile('x.png')))).toBe(false)
    expect(create).not.toHaveBeenCalled()
    expect(toastSnapshots('error')).toContainEqual(
      expect.objectContaining({ title: '文件类型错误', description: '请选择 .svg 格式的文件' }),
    )
  })

  it('runs the type guard before the size guard and rejects oversize files', async () => {
    const create = vi.fn(async () => makeTicket())
    const { result } = renderHook(() => useFileUpload(hookOptions({ create })))
    expect(await act(() => result.current.upload(makeFile('x.svg', 101)))).toBe(false)
    expect(toastSnapshots('error').at(-1)).toMatchObject({
      title: '文件过大（101 B）',
      description: '大小上限为 100 B。',
    })
    expect(await act(() => result.current.upload(makeFile('x.png', 101)))).toBe(false)
    expect(toastSnapshots('error').at(-1)).toMatchObject({
      title: '文件类型错误',
      description: '请选择 .svg 格式的文件',
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('routes guard failures to onError with the description', async () => {
    const onError = vi.fn()
    const { result } = renderHook(() => useFileUpload(hookOptions({ onError })))
    expect(await act(() => result.current.upload(makeFile('x.png')))).toBe(false)
    expect(onError).toHaveBeenCalledWith('请选择 .svg 格式的文件')
  })

  it('starts the run for the selected file after the guards pass', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const create = vi.fn(async () => makeTicket())
    const { result } = renderHook(() => useFileUpload(hookOptions({ create })))
    const file = makeFile('x.SVG')
    const promise = beginUpload(result.current.upload, file)
    await finishTransfer(stack, file.size)
    expect(await promise).toBe(true)
    expect(create).toHaveBeenCalledWith(file, {}, expect.any(AbortSignal))
  })

  it('returns false and reports a missing FormData file', async () => {
    const onError = vi.fn()
    const create = vi.fn(async () => makeTicket())
    const { result } = renderHook(() => useFileUpload(hookOptions({ onError, create })))
    expect(await act(() => result.current.upload(new FormData()))).toBe(false)
    expect(onError).toHaveBeenCalledWith('请上传文件')
    expect(create).not.toHaveBeenCalled()
  })
})

describe('useFileUpload — create/complete choreography', () => {
  it('uploads through create and complete with the shared resume-intent snapshot', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const create = vi.fn(async () => makeTicket())
    const complete = vi.fn(async () => ({ font: { id: 'f1' } }))
    const onSuccess = vi.fn()
    const { result } = renderHook(() =>
      useFileUpload(hookOptions({ create, complete, fields: { slot: 'og' }, onSuccess })),
    )
    expect(result.current.pending).toBe(false)
    const file = makeFile('x.svg', 10)
    const promise = beginUpload(result.current.upload, file)
    await act(async () => {
      await flush()
    })
    expect(create).toHaveBeenCalledWith(file, { slot: 'og' }, expect.any(AbortSignal))
    const captured = createResumableUploadMock.mock.lastCall?.[0]
    expect(captured?.resume.key).toBe('font:test')
    expect(captured?.resume.intent).toEqual({ kind: 'font', slot: 'og' })
    expect(result.current.pending).toBe(true)
    expect(result.current.state?.phase).toBe('preparing')
    expect(complete).not.toHaveBeenCalled()

    await finishTransfer(stack, 10)
    expect(await promise).toBe(true)
    expect(complete).toHaveBeenCalledTimes(1)
    expect(complete).toHaveBeenCalledWith(TICKET_ID, { slot: 'og' })
    expect(onSuccess).toHaveBeenCalledWith({ font: { id: 'f1' } })
    expect(result.current.pending).toBe(false)
    expect(result.current.state?.phase).toBe('success')
  })

  it('keeps the create intent free of the completion password while still passing it to create', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const create = vi.fn(async () => makeTicket())
    const { result } = renderHook(() =>
      useFileUpload(
        hookOptions({
          create,
          kind: 'setupBackup',
          resumeKey: 'setup:restore',
          fields: { password: 'secret' },
          accept: undefined,
          maxBytes: undefined,
        }),
      ),
    )
    const file = makeFile('x.svg', 10)
    const promise = beginUpload(result.current.upload, file)
    await act(async () => {
      await flush()
    })
    expect(create).toHaveBeenCalledWith(file, { password: 'secret' }, expect.any(AbortSignal))
    const captured = createResumableUploadMock.mock.lastCall?.[0]
    expect(captured?.resume.intent).toEqual({ kind: 'setupBackup' })
    await finishTransfer(stack, 10)
    expect(await promise).toBe(true)
  })

  it('reads the FormData file and extra fields into the create snapshot', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const create = vi.fn(async () => makeTicket())
    const { result } = renderHook(() => useFileUpload(hookOptions({ create, fields: { slot: 'og' } })))
    const form = new FormData()
    const file = makeFile('x.bin', 10)
    form.set('file', file)
    form.set('password', 'secret')
    form.set('csrf_token', 'do-not-submit')
    const promise = beginUpload(result.current.upload, form)
    await act(async () => {
      await flush()
    })
    expect(create).toHaveBeenCalledWith(file, { slot: 'og', password: 'secret' }, expect.any(AbortSignal))
    const captured = createResumableUploadMock.mock.lastCall?.[0]
    expect(captured?.resume.intent).toEqual({ kind: 'font', slot: 'og' })
    await finishTransfer(stack, 10)
    expect(await promise).toBe(true)
  })

  it('surfaces an onSuccess throw through the error channel and returns false', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const { result } = renderHook(() =>
      useFileUpload(
        hookOptions({
          onSuccess: () => {
            throw new Error('refresh failed')
          },
        }),
      ),
    )
    const promise = beginUpload(result.current.upload, makeFile('x.svg', 10))
    await finishTransfer(stack, 10)
    expect(await promise).toBe(false)
    expect(toastSnapshots('error')).toContainEqual(
      expect.objectContaining({ title: '上传失败', description: 'refresh failed' }),
    )
  })
})

describe('useFileUpload — pause, resume, cancel, retry', () => {
  it('pauses, resumes and cancels the live run', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const { result } = renderHook(() => useFileUpload(hookOptions()))
    const file = makeFile('x.svg', 10)
    const promise = beginUpload(result.current.upload, file)
    await act(async () => {
      await flush()
      stack.last?.respond({ status: 200, headers: headHeaders(0, 10) })
      await flush()
    })
    expect(result.current.state?.phase).toBe('uploading')

    await act(async () => {
      await result.current.pause()
    })
    expect(result.current.state?.phase).toBe('paused')
    expect(result.current.pending).toBe(false)

    await act(async () => {
      await result.current.resume()
      await flush()
    })
    expect(result.current.state?.phase).toBe('preparing')
    await act(async () => {
      stack.last?.respond({ status: 200, headers: headHeaders(0, 10) })
      await flush()
    })
    expect(result.current.state?.phase).toBe('uploading')

    await act(async () => {
      const cancelled = result.current.cancel()
      await flush()
      stack.ofMethod('DELETE')[0]?.respond({ status: 204, headers: {} })
      await cancelled
    })
    expect(result.current.state?.phase).toBe('cancelled')
    await act(async () => {
      expect(await promise).toBe(false)
    })
    expect(result.current.pending).toBe(false)
  })

  it('does not report a cancelled run', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const onError = vi.fn()
    const { result } = renderHook(() => useFileUpload(hookOptions({ onError })))
    const promise = beginUpload(result.current.upload, makeFile('x.svg', 10))
    await act(async () => {
      await flush()
      stack.last?.respond({ status: 200, headers: headHeaders(0, 10) })
      await flush()
    })
    await act(async () => {
      const cancelled = result.current.cancel()
      await flush()
      stack.ofMethod('DELETE')[0]?.respond({ status: 204, headers: {} })
      await cancelled
    })
    await act(async () => {
      expect(await promise).toBe(false)
    })
    expect(onError).not.toHaveBeenCalled()
    expect(toastSnapshots('error')).toHaveLength(0)
  })

  it('shows a failed run through state alone and retries the completion via status.actions.retry', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(null, {
            status: 200,
            headers: {
              'Upload-Offset': '10',
              'Upload-Length': '10',
              'Upload-Expires': new Date(Date.now() + HOUR_MS).toISOString(),
            },
          }),
      ),
    )
    const create = vi.fn(async () => makeTicket())
    let completeCalls = 0
    const complete = vi.fn(async () => {
      completeCalls += 1
      if (completeCalls === 1) {
        throw new Error('restore machine busy')
      }
      return { accepted: true }
    })
    const onError = vi.fn()
    const onSuccess = vi.fn()
    const { result } = renderHook(() => useFileUpload(hookOptions({ create, complete, onError, onSuccess })))
    const promise = beginUpload(result.current.upload, makeFile('x.svg', 10))
    await finishTransfer(stack, 10)
    expect(await promise).toBe(false)
    expect(onError).not.toHaveBeenCalled()
    expect(toastSnapshots('error')).toHaveLength(0)
    expect(result.current.state?.phase).toBe('error')
    expect(result.current.state?.error?.message).toBe('restore machine busy')
    expect(result.current.state?.error?.resumable).toBe(true)
    expect(result.current.pending).toBe(false)

    act(() => {
      result.current.status.actions.retry?.()
    })
    await act(async () => {
      await flush()
    })
    expect(complete).toHaveBeenCalledTimes(2)
    expect(create).toHaveBeenCalledTimes(1)
    expect(onSuccess).toHaveBeenCalledWith({ accepted: true })
    expect(result.current.state?.phase).toBe('success')
  })

  it('does not toast a failed run when no onError is given', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline')
      }),
    )
    const complete = vi.fn(async () => {
      throw new Error('server exploded')
    })
    const { result } = renderHook(() => useFileUpload(hookOptions({ complete })))
    const promise = beginUpload(result.current.upload, makeFile('x.svg', 10))
    await finishTransfer(stack, 10)
    expect(await promise).toBe(false)
    expect(toastSnapshots('error')).toHaveLength(0)
    expect(result.current.state?.phase).toBe('error')
    expect(result.current.state?.error?.message).toBe('server exploded')
  })

  it('reopens the file picker through onStartOver for a non-resumable failure', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const create = vi.fn(async () => makeTicket())
    const onStartOver = vi.fn()
    const { result } = renderHook(() => useFileUpload(hookOptions({ create, onStartOver })))
    const promise = beginUpload(result.current.upload, makeFile('x.svg', 10))
    await act(async () => {
      await flush()
      stack.last?.respond({ status: 404, headers: {} })
      await flush()
    })
    expect(await promise).toBe(false)
    expect(result.current.state?.phase).toBe('error')
    expect(result.current.state?.error?.resumable).toBe(false)

    act(() => {
      result.current.status.actions.retry?.()
    })
    expect(onStartOver).toHaveBeenCalledTimes(1)
    expect(stack.ofMethod('HEAD')).toHaveLength(1)
  })
})

describe('useFileUpload — pending resume records', () => {
  it('lists and discards a record an earlier run left behind through status.actions.discard', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const seeder = createResumableUpload({
      scope: 'admin',
      kind: 'font',
      resume: { key: 'font:test', intent: { kind: 'font' } },
      create: async () => makeTicket(),
      complete: async () => ({ font: { id: 'f1' } }),
    })
    void seeder.start(makeFile('x.svg', 10)).catch(() => undefined)
    await act(async () => {
      await flush()
    })

    const { result } = renderHook(() => useFileUpload(hookOptions()))
    await act(async () => {
      await flush()
    })
    expect(result.current.pendingUploads).toHaveLength(1)
    const record = result.current.pendingUploads[0]
    expect(record.ticket.id).toBe(TICKET_ID)

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline')
      }),
    )
    await act(async () => {
      result.current.status.actions.discard?.(record)
      await flush()
    })
    expect(result.current.pendingUploads).toHaveLength(0)
  })

  it('leaves the active run out of pendingUploads once uploadId is known', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    const seeder = createResumableUpload({
      scope: 'admin',
      kind: 'font',
      resume: { key: 'font:test', intent: { kind: 'font' } },
      create: async () => makeTicket(),
      complete: async () => ({ font: { id: 'f1' } }),
    })
    void seeder.start(makeFile('x.svg', 10)).catch(() => undefined)
    await act(async () => {
      await flush()
    })

    const { result } = renderHook(() => useFileUpload(hookOptions()))
    await act(async () => {
      await flush()
    })
    expect(result.current.pendingUploads).toHaveLength(1)

    const promise = beginUpload(result.current.upload, makeFile('x.svg', 10))
    await act(async () => {
      await flush()
    })
    expect(result.current.state?.uploadId).toBe(TICKET_ID)
    expect(result.current.pendingUploads).toHaveLength(0)

    await finishTransfer(stack, 10)
    expect(await promise).toBe(true)
    expect(result.current.pendingUploads).toHaveLength(0)
  })
})

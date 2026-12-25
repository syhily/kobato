// @vitest-environment happy-dom

import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'

import { tZhCN } from '@kobato/api/tests/utils/i18n'
import { listPendingResumableUploads } from '@kobato/sdk/browser/resumable-upload'
import { headHeaders } from '@kobato/sdk/tests/utils/resumable-upload-harness'
import { FakeHttpStack, installTusFakes, primeTusFakes, restoreTusDefaults } from '@kobato/sdk/tests/utils/tus-fakes'
import { ORPCError } from '@orpc/server'
import { act, waitFor } from '@testing-library/react'
import { renderHookWithI18n, renderWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato, type StubbedKobato } from '@tests/utils/stub-kobato'
import { activeToasts } from '@tests/utils/toast-probe'
import { StrictMode } from 'react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { waitForRestartAndReport, useBackupUploadRestore } from '@/ui/settings/backup/use-backup-restore'

function toastByType(type: 'error' | 'success' | 'default') {
  return activeToasts().filter((t) => (type === 'default' ? t.type === undefined : t.type === type))
}
function toastCalledWithTitle(type: 'error' | 'success' | 'default', title: string): boolean {
  return toastByType(type).some((t) => t.title === title)
}

const EXPIRED: ErrorMessageDescriptor = {
  messageKey: 'admin.settings.backup.restore.expired',
}
const WRONG_PASSWORD: ErrorMessageDescriptor = {
  messageKey: 'error.api.badRequest',
}

const TICKET_ID = '00000000-0000-4000-8000-000000000001'

let decryptAnswer: () => unknown
let restoreProgressAnswer: () => unknown
let restoreStatusAnswer: () => unknown

function requestUrl(input: RequestInfo | URL): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
}

function ticket() {
  return {
    id: TICKET_ID,
    uploadUrl: `${location.origin}/rpc/tus/admin/${TICKET_ID}`,
    chunkSize: 1024,
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  }
}

function restoreSeam(): StubbedKobato {
  return installStubKobato({
    'admin.uploads.create': () => ticket(),
    'admin.backup.uploadRestore': () => ({ encrypted: true, token: 'tok-1' }),
    'admin.backup.uploadRestoreDecrypt': () => decryptAnswer(),
    'admin.backup.restoreProgress': () => restoreProgressAnswer(),
    'admin.backup.restoreStatus': () => restoreStatusAnswer(),
  })
}

async function transferThrough(stack: FakeHttpStack, size: number): Promise<void> {
  await waitFor(() => expect(stack.last?.method).toBe('HEAD'))
  stack.last?.respond({ status: 200, headers: headHeaders(0, size) })
  await waitFor(() => expect(stack.last?.method).toBe('PATCH'))
  stack.last?.respond({ status: 204, headers: headHeaders(size, size) })
}

async function parkedHook() {
  await primeTusFakes()
  const stack = new FakeHttpStack()
  installTusFakes(stack)
  const seam = restoreSeam()
  const hook = renderHookWithI18n(() => useBackupUploadRestore())
  const file = new File(['encrypted-bytes'], 'backup.db.tar.gz.enc')
  act(() => {
    hook.result.current.startUpload(file)
  })
  await transferThrough(stack, file.size)
  await waitFor(() => expect(hook.result.current.state.pendingToken).toBe('tok-1'))
  return { hook, seam }
}

beforeEach(async () => {
  await primeTusFakes()
  toast.dismiss()
  vi.clearAllMocks()
  decryptAnswer = () => ({ accepted: true })
  restoreProgressAnswer = () => ({ stage: 'idle', percent: null })
  restoreStatusAnswer = () => ({ phase: 'idle', startedAt: '', configApplied: false })
})

afterEach(async () => {
  vi.restoreAllMocks()
  await restoreTusDefaults()
})

describe('useBackupUploadRestore.uploadRestore over tus', () => {
  it('enters the decrypt step when the completion parks with an encrypted-archive token', async () => {
    await parkedHook()
    expect(toastByType('error')).toHaveLength(0)
  })

  it('keeps the run retryable when the completion fails while the upload is complete', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    restoreSeam()
    let completionCalls = 0
    installStubKobato({
      'admin.uploads.create': () => ticket(),
      'admin.backup.uploadRestore': () => {
        completionCalls += 1
        if (completionCalls === 1) {
          throw new ORPCError('SERVICE_UNAVAILABLE', { message: '服务器仍在处理该上传，请稍后再试。' })
        }
        return { encrypted: true, token: 'tok-1' }
      },
      'admin.backup.restoreProgress': () => restoreProgressAnswer(),
    })
    const stubFetch = globalThis.fetch
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.endsWith(TICKET_ID)) {
        return new Response(null, { status: 200, headers: headHeaders(15, 15) })
      }
      return stubFetch(input, init)
    })
    const hook = renderHookWithI18n(() => useBackupUploadRestore())
    const file = new File(['encrypted-bytes'], 'backup.db.tar.gz.enc')
    act(() => {
      hook.result.current.startUpload(file)
    })
    await transferThrough(stack, file.size)

    await waitFor(() => expect(hook.result.current.uploadState?.phase).toBe('error'))
    expect(hook.result.current.uploadState?.error?.resumable).toBe(true)
    expect(hook.result.current.state.active).toBe(true)
    expect(hook.result.current.state.step).toBe('uploading')

    act(() => {
      hook.result.current.uploadActions.retry?.()
    })
    await waitFor(() => expect(hook.result.current.state.pendingToken).toBe('tok-1'))
    expect(completionCalls).toBe(2)
    expect(hook.result.current.uploadState?.phase).toBe('success')
    fetchSpy.mockRestore()
    hook.unmount()
  })

  it('excludes the failed run ticket from the pending list after a resumable error', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    installStubKobato({
      'admin.uploads.create': () => ticket(),
      'admin.backup.uploadRestore': () => {
        throw new ORPCError('SERVICE_UNAVAILABLE', { message: '服务器仍在处理该上传，请稍后再试。' })
      },
      'admin.backup.restoreProgress': () => restoreProgressAnswer(),
    })
    const stubFetch = globalThis.fetch
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = requestUrl(input)
      if (url.endsWith(TICKET_ID)) {
        return new Response(null, { status: 200, headers: headHeaders(15, 15) })
      }
      return stubFetch(input, init)
    })
    const hook = renderHookWithI18n(() => useBackupUploadRestore())
    const file = new File(['encrypted-bytes'], 'backup.db.tar.gz.enc')
    act(() => {
      hook.result.current.startUpload(file)
    })
    await transferThrough(stack, file.size)

    await waitFor(() => expect(hook.result.current.uploadState?.phase).toBe('error'))
    expect(hook.result.current.uploadState?.error?.resumable).toBe(true)
    expect(hook.result.current.uploadState?.uploadId).toBe(TICKET_ID)
    expect(
      listPendingResumableUploads({ scope: 'admin', key: 'backup:restore' }).some(
        (record) => record.ticket.id === TICKET_ID,
      ),
    ).toBe(true)
    await waitFor(() =>
      expect(hook.result.current.pendingUploads.some((record) => record.ticket.id === TICKET_ID)).toBe(false),
    )
    fetchSpy.mockRestore()
    hook.unmount()
  })

  it('resets the domain state when the run is cancelled', async () => {
    await primeTusFakes()
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    restoreSeam()
    const hook = renderHookWithI18n(() => useBackupUploadRestore())
    act(() => {
      hook.result.current.startUpload(new File(['backup-bytes'], 'backup.db'))
    })
    await waitFor(() => expect(stack.last?.method).toBe('HEAD'))
    stack.last?.respond({ status: 200, headers: headHeaders(0, 11) })

    act(() => {
      hook.result.current.cancelPending()
    })
    await waitFor(() => expect(hook.result.current.state.active).toBe(false))
    expect(hook.result.current.uploadState?.phase).toBe('cancelled')
    hook.unmount()
  })
})

describe('useBackupUploadRestore.uploadActions', () => {
  it('offers cancel while uploading and resets the panel to idle', async () => {
    await primeTusFakes()
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    restoreSeam()
    const hook = renderHookWithI18n(() => useBackupUploadRestore())
    act(() => {
      hook.result.current.startUpload(new File(['backup-bytes'], 'backup.db'))
    })
    await waitFor(() => expect(stack.last?.method).toBe('HEAD'))
    stack.last?.respond({ status: 200, headers: headHeaders(0, 11) })
    await waitFor(() => expect(hook.result.current.uploadState?.phase).toBe('uploading'))

    expect(hook.result.current.uploadActions.cancel).toBeTypeOf('function')
    act(() => {
      hook.result.current.uploadActions.cancel?.()
    })
    await waitFor(() => expect(hook.result.current.uploadState?.phase).toBe('cancelled'))
    expect(hook.result.current.state.active).toBe(false)
    expect(hook.result.current.state.step).toBe('uploading')
    expect(hook.result.current.state.percent).toBeNull()
    hook.unmount()
  })

  it('offers cancel while paused and resets the panel to idle', async () => {
    await primeTusFakes()
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    restoreSeam()
    const hook = renderHookWithI18n(() => useBackupUploadRestore())
    act(() => {
      hook.result.current.startUpload(new File(['backup-bytes'], 'backup.db'))
    })
    await waitFor(() => expect(stack.last?.method).toBe('HEAD'))
    stack.last?.respond({ status: 200, headers: headHeaders(0, 11) })
    await waitFor(() => expect(hook.result.current.uploadState?.phase).toBe('uploading'))
    act(() => {
      hook.result.current.uploadActions.pause?.()
    })
    await waitFor(() => expect(hook.result.current.uploadState?.phase).toBe('paused'))

    expect(hook.result.current.uploadActions.cancel).toBeTypeOf('function')
    act(() => {
      hook.result.current.uploadActions.cancel?.()
    })
    await waitFor(() => expect(hook.result.current.uploadState?.phase).toBe('cancelled'))
    expect(hook.result.current.state.active).toBe(false)
    expect(hook.result.current.state.step).toBe('uploading')
    hook.unmount()
  })

  it('offers cancel while retrying and resets the panel to idle', async () => {
    await primeTusFakes()
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    restoreSeam()
    const hook = renderHookWithI18n(() => useBackupUploadRestore())
    act(() => {
      hook.result.current.startUpload(new File(['backup-bytes'], 'backup.db'))
    })
    await waitFor(() => expect(stack.last?.method).toBe('HEAD'))
    stack.last?.respond({ status: 200, headers: headHeaders(0, 11) })
    await waitFor(() => expect(stack.last?.method).toBe('PATCH'))
    stack.last?.respond({ status: 500, headers: {} })
    await waitFor(() => expect(hook.result.current.uploadState?.phase).toBe('retrying'))
    expect(hook.result.current.uploadState?.attempt).toBe(1)
    expect(hook.result.current.state.active).toBe(true)

    expect(hook.result.current.uploadActions.cancel).toBeTypeOf('function')
    act(() => {
      hook.result.current.uploadActions.cancel?.()
    })
    await waitFor(() => expect(hook.result.current.uploadState?.phase).toBe('cancelled'))
    expect(hook.result.current.state.active).toBe(false)
    expect(hook.result.current.state.step).toBe('uploading')
    expect(hook.result.current.state.percent).toBeNull()
    hook.unmount()
  })

  it('offers cancel on a resumable error and resets the panel to idle', async () => {
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    installStubKobato({
      'admin.uploads.create': () => ticket(),
      'admin.backup.uploadRestore': () => {
        throw new ORPCError('SERVICE_UNAVAILABLE', { message: '服务器仍在处理该上传，请稍后再试。' })
      },
      'admin.backup.restoreProgress': () => restoreProgressAnswer(),
    })
    const stubFetch = globalThis.fetch
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = requestUrl(input)
      if (url.endsWith(TICKET_ID)) {
        return new Response(null, { status: 200, headers: headHeaders(15, 15) })
      }
      return stubFetch(input, init)
    })
    const hook = renderHookWithI18n(() => useBackupUploadRestore())
    const file = new File(['encrypted-bytes'], 'backup.db.tar.gz.enc')
    act(() => {
      hook.result.current.startUpload(file)
    })
    await transferThrough(stack, file.size)
    await waitFor(() => expect(hook.result.current.uploadState?.phase).toBe('error'))
    expect(hook.result.current.uploadState?.error?.resumable).toBe(true)

    expect(hook.result.current.uploadActions.cancel).toBeTypeOf('function')
    act(() => {
      hook.result.current.uploadActions.cancel?.()
    })
    await waitFor(() => expect(hook.result.current.uploadState?.phase).toBe('cancelled'))
    expect(hook.result.current.state.active).toBe(false)
    expect(hook.result.current.state.step).toBe('uploading')
    fetchSpy.mockRestore()
    hook.unmount()
  })

  it('resets the panel from the non-resumable Start again action so the picker is usable again', async () => {
    await primeTusFakes()
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    installStubKobato({
      'admin.uploads.create': () => {
        throw new ORPCError('FORBIDDEN', { message: 'not allowed' })
      },
      'admin.backup.restoreProgress': () => restoreProgressAnswer(),
    })
    const hook = renderHookWithI18n(() => useBackupUploadRestore())
    act(() => {
      hook.result.current.startUpload(new File(['backup-bytes'], 'backup.db'))
    })
    await waitFor(() => expect(hook.result.current.uploadState?.phase).toBe('error'))
    expect(hook.result.current.uploadState?.error?.resumable).toBe(false)
    expect(hook.result.current.state.active).toBe(true)

    act(() => {
      hook.result.current.uploadActions.retry?.()
    })
    await waitFor(() => expect(hook.result.current.state.active).toBe(false))
    expect(hook.result.current.state.step).toBe('uploading')
    expect(hook.result.current.state.percent).toBeNull()
    hook.unmount()
  })
})

describe('useBackupUploadRestore.controller lifetime', () => {
  it('re-seeds a live controller across a simulated StrictMode remount and can still start an upload', async () => {
    await primeTusFakes()
    const stack = new FakeHttpStack()
    installTusFakes(stack)
    restoreSeam()
    let probe: ReturnType<typeof useBackupUploadRestore> | null = null
    function Probe(): null {
      probe = useBackupUploadRestore()
      return null
    }
    renderWithI18n(
      <StrictMode>
        <Probe />
      </StrictMode>,
    )

    const file = new File(['encrypted-bytes'], 'backup.db.tar.gz.enc')
    act(() => {
      probe?.startUpload(file)
    })
    await transferThrough(stack, file.size)
    await waitFor(() => expect(probe?.state.pendingToken).toBe('tok-1'))
    expect(toastByType('error')).toHaveLength(0)
  })
})

describe('useBackupUploadRestore.submitPassword over oRPC', () => {
  it('hands the parked token to uploadRestoreDecrypt and enters the restart tail on acceptance', async () => {
    const { hook, seam } = await parkedHook()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    await act(async () => {
      hook.result.current.submitPassword('right-password')
    })

    await waitFor(() => expect(hook.result.current.state.step).toBe('switching'))
    const decryptCall = fetchSpy.mock.calls.find(([input]) => requestUrl(input).includes('uploadRestoreDecrypt'))
    expect(seam.callsFor('admin.backup.uploadRestoreDecrypt')).toEqual([{ token: 'tok-1', password: 'right-password' }])
    expect(decryptCall?.[1]?.signal).toEqual(expect.any(AbortSignal))
    expect(hook.result.current.state.pendingToken).toBeNull()
    expect(toastByType('error')).toHaveLength(0)
    hook.unmount()
  })

  it('resets the whole flow on a GONE wire rejection without probing the machine', async () => {
    restoreProgressAnswer = () => {
      throw new Error('poll failed')
    }
    decryptAnswer = () => {
      throw new ORPCError('GONE', {
        message: '上传会话已过期，请重新上传备份文件。',
        data: { descriptor: EXPIRED },
      })
    }
    const { hook } = await parkedHook()

    await act(async () => {
      hook.result.current.submitPassword('any-password')
    })

    await waitFor(() => expect(hook.result.current.state.active).toBe(false))
    expect(toastByType('error')).toContainEqual(
      expect.objectContaining({ title: '还原失败', description: '上传会话已过期，请重新上传备份文件。' }),
    )
    expect(toastByType('error').some((t) => t.title === '上传还原失败')).toBe(false)
    hook.unmount()
  })

  it('keeps the flow retryable on a wrong-password BAD_REQUEST — passwordPending clears, state stays active', async () => {
    restoreProgressAnswer = () => {
      throw new Error('poll failed')
    }
    decryptAnswer = () => {
      throw new ORPCError('BAD_REQUEST', {
        message: '备份密码错误或文件已损坏',
        data: { descriptor: WRONG_PASSWORD },
      })
    }
    const { hook } = await parkedHook()

    await act(async () => {
      hook.result.current.submitPassword('wrong-password')
    })

    await waitFor(() => expect(hook.result.current.state.passwordPending).toBe(false))
    expect(hook.result.current.state.active).toBe(true)
    expect(hook.result.current.state.pendingToken).toBe('tok-1')
    expect(hook.result.current.state.step).toBe('decrypting')
    expect(toastByType('error')).toContainEqual(
      expect.objectContaining({ title: '还原失败', description: '备份密码错误或文件已损坏' }),
    )
    expect(toastByType('error').some((t) => t.title === '上传还原失败')).toBe(false)
    hook.unmount()
  })

  it('recovers into the restart tail when the decrypt call fails as a network error and the machine is already restoring', async () => {
    restoreProgressAnswer = () => ({ stage: 'draining', percent: null })
    const { hook, seam } = await parkedHook()
    const stubFetch = globalThis.fetch
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (requestUrl(input).includes('uploadRestoreDecrypt')) {
        return Promise.reject(new TypeError('Failed to fetch'))
      }
      return stubFetch(input, init)
    })

    await act(async () => {
      hook.result.current.submitPassword('right-password')
    })

    await waitFor(() => expect(hook.result.current.state.step).toBe('switching'))
    const decryptCall = fetchSpy.mock.calls.find(([input]) => requestUrl(input).includes('uploadRestoreDecrypt'))
    const progressCall = fetchSpy.mock.calls.find(([input]) => requestUrl(input).includes('restoreProgress'))
    expect(decryptCall?.[1]?.signal).toEqual(expect.any(AbortSignal))
    expect(progressCall?.[1]?.signal).toEqual(expect.any(AbortSignal))
    expect(seam.callsFor('admin.backup.restoreProgress')).toContainEqual(undefined)
    expect(toastByType('error')).toHaveLength(0)
    hook.unmount()
  })

  it('cancelPending aborts the in-flight decrypt request', async () => {
    decryptAnswer = () => new Promise(() => undefined)
    const { hook } = await parkedHook()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    act(() => {
      hook.result.current.submitPassword('right-password')
    })
    await waitFor(() =>
      expect(fetchSpy.mock.calls.some(([input]) => requestUrl(input).includes('uploadRestoreDecrypt'))).toBe(true),
    )
    const decryptCall = fetchSpy.mock.calls.find(([input]) => requestUrl(input).includes('uploadRestoreDecrypt'))

    act(() => {
      hook.result.current.cancelPending()
    })

    expect(decryptCall?.[1]?.signal?.aborted).toBe(true)
    expect(hook.result.current.state.active).toBe(false)
    hook.unmount()
  })
})

describe('waitForRestartAndReport over oRPC', () => {
  const reload = vi.fn()

  beforeEach(() => {
    Object.defineProperty(window.location, 'reload', { configurable: true, writable: true, value: reload })
  })

  function restartSeamWithReady(): StubbedKobato {
    const seam = restoreSeam()
    const stubFetch = globalThis.fetch
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (requestUrl(input).endsWith('/ready')) {
        return Promise.resolve(new Response('ok', { status: 200 }))
      }
      return stubFetch(input, init)
    })
    return seam
  }

  it('reports the completed restore with the applied-config copy and reloads', async () => {
    restoreStatusAnswer = () => ({ phase: 'completed', startedAt: '2026-01-01T00:00:00Z', configApplied: true })
    const seam = restartSeamWithReady()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    await expect(waitForRestartAndReport(new AbortController().signal, tZhCN)).resolves.toBe(true)
    const statusCall = fetchSpy.mock.calls.find(([input]) => requestUrl(input).includes('restoreStatus'))
    expect(toastByType('success').some((t) => t.title === '备份已还原；配置文件已替换，将在下次重启后生效')).toBe(true)
    expect(reload).toHaveBeenCalled()
    expect(statusCall?.[1]?.signal).toEqual(expect.any(AbortSignal))
    expect(seam.callsFor('admin.backup.restoreStatus')).toEqual([undefined])
  })

  it('reports a failed restore through the error toast', async () => {
    restoreStatusAnswer = () => ({
      phase: 'failed',
      startedAt: '2026-01-01T00:00:00Z',
      error: 'disk exploded',
    })
    restartSeamWithReady()

    await expect(waitForRestartAndReport(new AbortController().signal, tZhCN)).resolves.toBe(true)
    expect(toastByType('error')).toContainEqual(
      expect.objectContaining({ title: '还原失败', description: 'disk exploded' }),
    )
    expect(reload).toHaveBeenCalled()
  })

  it('falls back to the service-recovered notice after five non-terminal status reads', async () => {
    vi.useFakeTimers()
    try {
      restoreStatusAnswer = () => ({ phase: 'idle', startedAt: '' })
      const seam = restartSeamWithReady()
      const pending = waitForRestartAndReport(new AbortController().signal, tZhCN)
      await vi.advanceTimersByTimeAsync(0)
      for (let read = 0; read < 5; read++) {
        await vi.advanceTimersByTimeAsync(800)
      }
      await expect(pending).resolves.toBe(true)
      expect(toastCalledWithTitle('default', '服务已恢复，正在刷新页面')).toBe(true)
      expect(seam.callsFor('admin.backup.restoreStatus')).toHaveLength(5)
      expect(reload).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

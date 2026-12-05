// @vitest-environment happy-dom

import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'

import { tZhCN } from '@kobato/api/tests/utils/i18n'
import { ORPCError } from '@orpc/server'
import { act, waitFor } from '@testing-library/react'
import { renderHookWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato, type StubbedKobato } from '@tests/utils/stub-kobato'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { waitForRestartAndReport, useBackupUploadRestore } from '@/ui/settings/backup/use-backup-restore'

vi.mock('sonner', () => {
  const toast = Object.assign(vi.fn(), { error: vi.fn(), warning: vi.fn(), success: vi.fn() })
  return { toast, Toaster: () => null }
})

import { toast } from 'sonner'
const toastMock = vi.mocked(toast)

const EXPIRED: ErrorMessageDescriptor = {
  messageKey: 'admin.settings.backup.restore.expired',
  fallbackMessage: 'The backup expired; upload it again',
}
const WRONG_PASSWORD: ErrorMessageDescriptor = {
  messageKey: 'error.api.badRequest',
  fallbackMessage: 'Invalid request parameters.',
}

let decryptAnswer: () => unknown
let restoreProgressAnswer: () => unknown
let restoreStatusAnswer: () => unknown

function requestUrl(input: RequestInfo | URL): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
}

function restoreSeam(): StubbedKobato {
  return installStubKobato({
    'admin.backup.uploadRestoreDecrypt': () => decryptAnswer(),
    'admin.backup.restoreProgress': () => restoreProgressAnswer(),
    'admin.backup.restoreStatus': () => restoreStatusAnswer(),
  })
}

class FakeXhr {
  status = 0
  responseText = ''
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  upload = { onprogress: null }
  private url = ''

  open(_method: string, url: string): void {
    this.url = url
  }

  setRequestHeader(): void {
    return undefined
  }

  send(): void {
    queueMicrotask(() => {
      const body =
        this.url === '/rpc/admin/backup/uploadRestore' ? '{"json":{"encrypted":true,"token":"tok-1"}}' : '{"json":{}}'
      this.status = 200
      this.responseText = body
      this.onload?.()
    })
  }
}

async function parkedHook() {
  const hook = renderHookWithI18n(() => useBackupUploadRestore({ csrfToken: 'csrf' }))
  act(() => {
    hook.result.current.startUpload(new File(['encrypted-bytes'], 'backup.db.tar.gz.enc'))
  })
  await waitFor(() => expect(hook.result.current.state.pendingToken).toBe('tok-1'))
  return hook
}

beforeEach(() => {
  vi.clearAllMocks()
  decryptAnswer = () => ({ accepted: true })
  restoreProgressAnswer = () => ({ stage: 'idle', percent: null })
  restoreStatusAnswer = () => ({ phase: 'idle', startedAt: '', configApplied: false })
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useBackupUploadRestore.submitPassword over oRPC', () => {
  it('hands the parked token to uploadRestoreDecrypt and enters the restart tail on acceptance', async () => {
    const seam = restoreSeam()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const hook = await parkedHook()

    await act(async () => {
      hook.result.current.submitPassword('right-password')
    })

    await waitFor(() => expect(hook.result.current.state.step).toBe('switching'))
    const decryptCall = fetchSpy.mock.calls.find(([input]) => requestUrl(input).includes('uploadRestoreDecrypt'))
    expect(seam.callsFor('admin.backup.uploadRestoreDecrypt')).toEqual([{ token: 'tok-1', password: 'right-password' }])
    expect(decryptCall?.[1]?.signal).toEqual(expect.any(AbortSignal))
    expect(hook.result.current.state.pendingToken).toBeNull()
    expect(toastMock.error).not.toHaveBeenCalled()
    hook.unmount()
  })

  it('resets the whole flow on a GONE wire rejection without probing the machine', async () => {
    restoreSeam()
    restoreProgressAnswer = () => {
      throw new Error('poll failed')
    }
    decryptAnswer = () => {
      throw new ORPCError('GONE', {
        message: '上传会话已过期，请重新上传备份文件。',
        data: { descriptor: EXPIRED },
      })
    }
    const hook = await parkedHook()

    await act(async () => {
      hook.result.current.submitPassword('any-password')
    })

    await waitFor(() => expect(hook.result.current.state.active).toBe(false))
    expect(toastMock.error).toHaveBeenCalledWith('还原失败', {
      description: '上传会话已过期，请重新上传备份文件。',
    })
    expect(toastMock.error).not.toHaveBeenCalledWith('上传还原失败', expect.anything())
    hook.unmount()
  })

  it('keeps the flow retryable on a wrong-password BAD_REQUEST — passwordPending clears, state stays active', async () => {
    restoreSeam()
    restoreProgressAnswer = () => {
      throw new Error('poll failed')
    }
    decryptAnswer = () => {
      throw new ORPCError('BAD_REQUEST', {
        message: '备份密码错误或文件已损坏',
        data: { descriptor: WRONG_PASSWORD },
      })
    }
    const hook = await parkedHook()

    await act(async () => {
      hook.result.current.submitPassword('wrong-password')
    })

    await waitFor(() => expect(hook.result.current.state.passwordPending).toBe(false))
    expect(hook.result.current.state.active).toBe(true)
    expect(hook.result.current.state.pendingToken).toBe('tok-1')
    expect(hook.result.current.state.step).toBe('decrypting')
    expect(toastMock.error).toHaveBeenCalledWith('还原失败', { description: '备份密码错误或文件已损坏' })
    expect(toastMock.error).not.toHaveBeenCalledWith('上传还原失败', expect.anything())
    hook.unmount()
  })

  it('recovers into the restart tail when the decrypt call fails as a network error and the machine is already restoring', async () => {
    const seam = restoreSeam()
    restoreProgressAnswer = () => ({ stage: 'draining', percent: null })
    const stubFetch = globalThis.fetch
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (requestUrl(input).includes('uploadRestoreDecrypt')) {
        return Promise.reject(new TypeError('Failed to fetch'))
      }
      return stubFetch(input, init)
    })
    const hook = await parkedHook()

    await act(async () => {
      hook.result.current.submitPassword('right-password')
    })

    await waitFor(() => expect(hook.result.current.state.step).toBe('switching'))
    const decryptCall = fetchSpy.mock.calls.find(([input]) => requestUrl(input).includes('uploadRestoreDecrypt'))
    const progressCall = fetchSpy.mock.calls.find(([input]) => requestUrl(input).includes('restoreProgress'))
    expect(decryptCall?.[1]?.signal).toEqual(expect.any(AbortSignal))
    expect(progressCall?.[1]?.signal).toEqual(expect.any(AbortSignal))
    expect(seam.callsFor('admin.backup.restoreProgress')).toContainEqual(undefined)
    expect(toastMock.error).not.toHaveBeenCalled()
    hook.unmount()
  })

  it('cancelPending aborts the in-flight decrypt request', async () => {
    restoreSeam()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    decryptAnswer = () => new Promise(() => undefined)
    const hook = await parkedHook()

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
    expect(toastMock.success).toHaveBeenCalledWith('备份已还原；配置文件已替换，将在下次重启后生效')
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
    expect(toastMock.error).toHaveBeenCalledWith('还原失败', { description: 'disk exploded' })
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
      expect(toastMock).toHaveBeenCalledWith('服务已恢复，正在刷新页面')
      expect(seam.callsFor('admin.backup.restoreStatus')).toHaveLength(5)
      expect(reload).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

// @vitest-environment happy-dom
import type { UploadState } from '@kobato/sdk/browser/resumable-upload'
import type { StoredUploadRecord } from '@kobato/sdk/browser/resumable-upload-model'

import { fireEvent, render, screen } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { UploadStatus, type UploadStatusActions } from '@/ui/design/components/upload-status'

function state(overrides: Partial<UploadState> = {}): UploadState {
  return {
    phase: 'uploading',
    fileName: 'backup.zip',
    totalBytes: 10240,
    sentBytes: 4096,
    percent: 40,
    attempt: 0,
    retryAt: null,
    bytesPerSecond: null,
    reloadResumable: false,
    uploadId: null,
    error: null,
    ...overrides,
  }
}

function record(overrides: Partial<StoredUploadRecord> = {}): StoredUploadRecord {
  return {
    v: 1,
    scope: 'admin',
    key: 'backup:restore',
    ticket: {
      id: '0b6d6b6e-0000-4000-8000-000000000000',
      uploadUrl: '/rpc/tus/admin/0b6d6b6e',
      chunkSize: 1048576,
      expiresAt: '2026-03-02T12:00:00.000Z',
    },
    fileFacts: { name: 'backup.zip', type: 'application/zip', size: 10240, lastModified: 1772000000000 },
    intent: { kind: 'backup' },
    sentBytes: 5120,
    createdAt: '2026-03-01T12:00:00.000Z',
    ...overrides,
  }
}

function makeActions(): UploadStatusActions {
  return {
    pause: vi.fn(),
    resume: vi.fn(),
    cancel: vi.fn(),
    retry: vi.fn(),
    discard: vi.fn<(record: StoredUploadRecord) => void>(),
  }
}

function renderStatus(
  actions: UploadStatusActions,
  state: UploadState | null,
  pending?: readonly StoredUploadRecord[],
) {
  return render(
    wrapWithI18n(<UploadStatus actions={actions} density="inline" pending={pending} state={state} />, {
      locale: 'en-US',
    }),
  )
}

describe('ui/design/UploadStatus interactions', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows a fresh count on the first frame of each new countdown', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T12:00:00Z'))
    const actions = makeActions()
    const { rerender } = renderStatus(actions, state({ phase: 'retrying', retryAt: Date.now() + 3000 }))
    expect(screen.getByText('Connection lost. Retrying in 3s…')).toBeTruthy()

    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(screen.getByText('Connection lost. Retrying in 0s…')).toBeTruthy()

    rerender(
      wrapWithI18n(
        <UploadStatus actions={actions} density="inline" state={state({ phase: 'retrying', retryAt: null })} />,
        { locale: 'en-US' },
      ),
    )
    expect(screen.getByText('Connection lost. Retrying in 0s…')).toBeTruthy()

    act(() => {
      vi.advanceTimersByTime(2 * 60 * 60 * 1000)
    })

    rerender(
      wrapWithI18n(
        <UploadStatus
          actions={actions}
          density="inline"
          state={state({ phase: 'retrying', retryAt: Date.now() + 5000 })}
        />,
        { locale: 'en-US' },
      ),
    )
    expect(screen.getByText('Connection lost. Retrying in 5s…')).toBeTruthy()
  })

  it('discards the clicked pending record', () => {
    const actions = makeActions()
    const interrupted = record()
    const stale = record({
      key: 'font:foo',
      ticket: { ...record().ticket, id: '0b6d6b6e-0000-4000-8000-000000000001' },
      fileFacts: { name: 'font.woff2', type: '', size: 0, lastModified: 0 },
      sentBytes: 0,
    })
    renderStatus(actions, null, [interrupted, stale])
    fireEvent.click(screen.getAllByRole('button', { name: 'Discard' })[1]!)
    expect(actions.discard).toHaveBeenCalledTimes(1)
    expect(actions.discard).toHaveBeenCalledWith(stale)
  })

  it('renders two pending records that share a storage key without duplicate keys', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const actions = makeActions()
      const sharedKey = 'backup:restore'
      renderStatus(actions, null, [
        record({ key: sharedKey }),
        record({
          key: sharedKey,
          ticket: { ...record().ticket, id: '0b6d6b6e-0000-4000-8000-000000000001' },
          fileFacts: { name: 'font.woff2', type: '', size: 0, lastModified: 0 },
          sentBytes: 0,
        }),
      ])
      expect(screen.getByText('backup.zip was interrupted at 50%. Choose the same file to resume.')).toBeTruthy()
      expect(screen.getByText('font.woff2 was interrupted at 0%. Choose the same file to resume.')).toBeTruthy()
      expect(consoleError).not.toHaveBeenCalled()
    } finally {
      consoleError.mockRestore()
    }
  })

  it('pauses and cancels an uploading run', () => {
    const actions = makeActions()
    renderStatus(actions, state({ phase: 'uploading' }))
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(actions.pause).toHaveBeenCalledTimes(1)
    expect(actions.cancel).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(actions.cancel).toHaveBeenCalledTimes(1)
    expect(actions.pause).toHaveBeenCalledTimes(1)
  })

  it('resumes and cancels a paused run', () => {
    const actions = makeActions()
    renderStatus(actions, state({ phase: 'paused' }))
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    expect(actions.resume).toHaveBeenCalledTimes(1)
    expect(actions.cancel).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(actions.cancel).toHaveBeenCalledTimes(1)
    expect(actions.resume).toHaveBeenCalledTimes(1)
  })

  it('retries and cancels a resumable error run', () => {
    const actions = makeActions()
    renderStatus(
      actions,
      state({ phase: 'error', error: { message: 'boom', status: 500, resumable: true, authRequired: false } }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(actions.retry).toHaveBeenCalledTimes(1)
    expect(actions.cancel).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(actions.cancel).toHaveBeenCalledTimes(1)
    expect(actions.retry).toHaveBeenCalledTimes(1)
  })

  it('starts over through the retry callback for a non-resumable error', () => {
    const actions = makeActions()
    renderStatus(
      actions,
      state({ phase: 'error', error: { message: 'gone', status: 404, resumable: false, authRequired: false } }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Start again' }))
    expect(actions.retry).toHaveBeenCalledTimes(1)
    expect(actions.cancel).not.toHaveBeenCalled()
  })

  it('resumes through the resume callback for an auth-required error', () => {
    const actions = makeActions()
    renderStatus(
      actions,
      state({ phase: 'error', error: { message: 'unauthorized', status: 401, resumable: true, authRequired: true } }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    expect(actions.resume).toHaveBeenCalledTimes(1)
    expect(actions.retry).not.toHaveBeenCalled()
    expect(actions.cancel).not.toHaveBeenCalled()
  })
})

// @vitest-environment happy-dom

import type { UploadState } from '@kobato/sdk/browser/resumable-upload'
import type { ReactElement } from 'react'
import type { Mock } from 'vitest'

import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { testQueryClient } from '@tests/utils/render'

function renderUi(ui: ReactElement) {
  return render(<QueryClientProvider client={testQueryClient}>{wrapWithI18n(ui)}</QueryClientProvider>)
}
import type { FontsSettings } from '@kobato/api/floor/settings/types'

import { installStubKobato, type StubbedKobato } from '@tests/utils/stub-kobato'
import { MemoryRouter } from 'react-router'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { UseFileUploadOptions } from '@/ui/design/lib/use-file-upload'

const hookMock = vi.hoisted(() => {
  const state: {
    calls: UseFileUploadOptions[]
    upload: Mock
    pending: boolean
    uploadState: UploadState | null
    pause: Mock
    resume: Mock
    cancel: Mock
    retry: Mock
    discard: Mock
  } = {
    calls: [],
    upload: vi.fn(),
    pending: false,
    uploadState: null,
    pause: vi.fn(),
    resume: vi.fn(),
    cancel: vi.fn(),
    retry: vi.fn(),
    discard: vi.fn(),
  }
  return state
})

const useFileUploadMod = await import('@/ui/design/lib/use-file-upload')
vi.spyOn(useFileUploadMod, 'useFileUpload').mockImplementation(
  unsafeCast<typeof useFileUploadMod.useFileUpload>((options: UseFileUploadOptions) => {
    hookMock.calls.push(options)
    return {
      upload: hookMock.upload,
      pending: hookMock.pending,
      state: hookMock.uploadState,
      pendingUploads: [],
      pause: hookMock.pause,
      resume: hookMock.resume,
      cancel: hookMock.cancel,
      retry: hookMock.retry,
      discard: hookMock.discard,
      status: {
        state: hookMock.uploadState,
        pendingUploads: [],
        actions: {
          pause: hookMock.pause,
          resume: hookMock.resume,
          cancel: hookMock.cancel,
          retry: hookMock.retry,
          discard: hookMock.discard,
        },
      },
    }
  }),
)

afterAll(() => {
  vi.restoreAllMocks()
})

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'

import { FontsForm } from '@/ui/settings/FontsForm'

const fonts: FontsSettings = {
  og: { family: 'OPPOSans' },
  calendar: { family: 'OPPOSerif' },
  global: [],
  post: [],
  code: [],
}

let seam: StubbedKobato

function renderForm() {
  return renderUi(
    <MemoryRouter>
      <FontsForm fonts={fonts} />
    </MemoryRouter>,
  )
}

function optionsForSlot(slot: string): UseFileUploadOptions {
  const options = hookMock.calls.find((o) => o.fields?.slot === slot)
  if (!options) {
    throw new Error(`no useFileUpload call recorded for slot ${slot}`)
  }
  return options
}

function makeState(phase: UploadState['phase']): UploadState {
  return {
    phase,
    fileName: 'OPPOSans.ttf',
    totalBytes: 8,
    sentBytes: 4,
    percent: 50,
    attempt: 0,
    retryAt: null,
    bytesPerSecond: null,
    reloadResumable: true,
    uploadId: '00000000-0000-4000-8000-000000000001',
    error: null,
  }
}

beforeEach(() => {
  hookMock.calls.length = 0
  hookMock.upload.mockReset()
  hookMock.upload.mockResolvedValue(true)
  hookMock.pending = false
  hookMock.uploadState = null
  seam = installStubKobato({
    'admin.uploads.create': () => ({
      id: '00000000-0000-4000-8000-000000000001',
      uploadUrl: 'http://kobato.test/rpc/tus/admin/00000000-0000-4000-8000-000000000001',
      chunkSize: 1024,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    }),
    'admin.fonts.uploadCanvas': () => ({ font: { id: 'f1' } }),
  })
})

describe('FontsForm upload wiring', () => {
  it('hands each canvas slot the shared tus options', () => {
    renderForm()
    for (const slot of ['og', 'calendar']) {
      const options = optionsForSlot(slot)
      expect(options.kind).toBe('canvasFont')
      expect(options.resumeKey).toBe(`canvas-font:${slot}`)
      expect(options.create).toEqual(expect.any(Function))
      expect(options.complete).toEqual(expect.any(Function))
      expect(options.fields).toEqual({ slot })
      expect(options.accept).toEqual(['.ttf', '.otf'])
      expect(options.maxBytes).toBe(60 * 1024 * 1024)
      expect(options.messages?.invalidType).toEqual({
        title: '文件类型错误',
        description: '仅支持 .ttf 或 .otf 字体文件',
      })
      expect(options.messages?.tooLarge?.(new File([new Uint8Array(1)], 'x.ttf'))).toEqual({
        title: '文件过大',
        description: '字体文件大小上限为 60 MB',
      })
    }
    expect(optionsForSlot('og').messages?.success).toBe('OG 图字体 已上传')
    expect(optionsForSlot('calendar').messages?.success).toBe('日历图字体 已上传')
  })

  it('passes the file facts and slot through admin.uploads.create', async () => {
    renderForm()
    const file = new File([new Uint8Array(8)], 'OPPOSans.ttf', { type: 'font/ttf' })
    await optionsForSlot('og').create?.(file, { slot: 'og' }, new AbortController().signal)
    expect(seam.callsFor('admin.uploads.create')).toEqual([
      {
        kind: 'canvasFont',
        slot: 'og',
        file: { fileName: 'OPPOSans.ttf', contentType: 'font/ttf', byteLength: 8 },
      },
    ])
  })

  it('completes through admin.fonts.uploadCanvas with the upload id', async () => {
    renderForm()
    await optionsForSlot('og').complete?.('00000000-0000-4000-8000-000000000001', { slot: 'og' })
    expect(seam.callsFor('admin.fonts.uploadCanvas')).toEqual([{ uploadId: '00000000-0000-4000-8000-000000000001' }])
  })

  it('sends the selected file through the choreography', () => {
    renderForm()
    const file = new File([new Uint8Array(8)], 'OPPOSans.ttf')
    fireEvent.change(screen.getByLabelText('选择 OG 图字体 文件'), { target: { files: [file] } })
    expect(hookMock.upload).toHaveBeenCalledWith(file)
  })

  it('renders the run actions from UploadStatus while a transfer is live', () => {
    hookMock.uploadState = makeState('uploading')
    renderForm()
    const pauseButtons = screen.getAllByRole('button', { name: '暂停' })
    expect(pauseButtons).toHaveLength(2)
    fireEvent.click(pauseButtons[0])
    expect(hookMock.pause).toHaveBeenCalledTimes(1)
    const cancelButtons = screen.getAllByRole('button', { name: '取消' })
    fireEvent.click(cancelButtons[0])
    expect(hookMock.cancel).toHaveBeenCalledTimes(1)
  })

  it('disables the buttons and shows progress copy while pending', () => {
    hookMock.pending = true
    renderForm()
    const buttons = screen.getAllByRole('button', { name: '上传中…' })
    expect(buttons).toHaveLength(2)
    for (const button of buttons) {
      expect(button).toBeDisabled()
    }
  })
})

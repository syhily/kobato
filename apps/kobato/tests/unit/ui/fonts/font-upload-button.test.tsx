// @vitest-environment happy-dom

import type { UploadPhase, UploadState } from '@kobato/sdk/browser/resumable-upload'
import type { ReactNode } from 'react'
import type { Mock } from 'vitest'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { UseFileUploadOptions } from '@/ui/design/lib/use-file-upload'

const hookMock = vi.hoisted(() => {
  const state: {
    options: UseFileUploadOptions | undefined
    upload: Mock
    pending: boolean
    uploadState: UploadState | null
    pause: Mock
    resume: Mock
    cancel: Mock
    retry: Mock
    discard: Mock
  } = {
    options: undefined,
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

vi.mock('@/ui/design/lib/use-file-upload', () => ({
  useFileUpload: (options: UseFileUploadOptions) => {
    hookMock.options = options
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
  },
}))

import { wrapWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato, type StubbedKobato } from '@tests/utils/stub-kobato'
import { RouterProvider, createMemoryRouter } from 'react-router'

import { FontUploadButton } from '@/ui/fonts/FontUploadButton'

const TICKET_ID = '00000000-0000-4000-8000-000000000001'

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return function Wrapper({ children }: { children: ReactNode }) {
    const router = createMemoryRouter([{ path: '*', element: <>{wrapWithI18n(children)}</> }], {
      initialEntries: ['/'],
    })
    return (
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    )
  }
}

let seam: StubbedKobato

function options(): UseFileUploadOptions {
  if (!hookMock.options) {
    throw new Error('useFileUpload was not called')
  }
  return hookMock.options
}

function makeState(phase: UploadPhase, overrides: Partial<UploadState> = {}): UploadState {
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
    uploadId: TICKET_ID,
    error: null,
    ...overrides,
  }
}

function selectFile(file: File) {
  const input = document.querySelector('input[type="file"]')
  if (!(input instanceof HTMLInputElement)) {
    throw new TypeError('file input not rendered')
  }
  fireEvent.change(input, { target: { files: [file] } })
}

function fileInput(): HTMLInputElement {
  const input = document.querySelector('input[type="file"]')
  if (!(input instanceof HTMLInputElement)) {
    throw new TypeError('file input not rendered')
  }
  return input
}

beforeEach(() => {
  hookMock.options = undefined
  hookMock.upload.mockReset()
  hookMock.upload.mockResolvedValue(true)
  hookMock.pending = false
  hookMock.uploadState = null
  hookMock.pause.mockReset()
  hookMock.resume.mockReset()
  hookMock.cancel.mockReset()
  hookMock.retry.mockReset()
  hookMock.discard.mockReset()
  seam = installStubKobato({
    'admin.uploads.create': () => ({
      id: TICKET_ID,
      uploadUrl: `http://kobato.test/rpc/tus/admin/${TICKET_ID}`,
      chunkSize: 1024,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    }),
    'admin.fonts.upload': () => ({ font: { id: 'f1' } }),
  })
})

describe('FontUploadButton', () => {
  it('hands the package upload the shared tus options, with the family name tracked in the fields only', async () => {
    render(<FontUploadButton />, { wrapper: makeWrapper() })
    selectFile(new File([new Uint8Array(8)], 'OPPOSans.ttf'))

    expect(await screen.findByDisplayValue('OPPOSans')).toBeInTheDocument()

    const opts = options()
    expect(opts.kind).toBe('font')
    expect(opts.resumeKey).toBe('font:package')
    expect(opts.create).toEqual(expect.any(Function))
    expect(opts.complete).toEqual(expect.any(Function))
    expect(opts.accept).toEqual(['.ttf', '.otf'])
    expect(opts.maxBytes).toBe(60 * 1024 * 1024)
    expect(opts.messages?.invalidType).toEqual({ title: '仅支持 .ttf 或 .otf 字体文件' })
    expect(opts.messages?.tooLarge?.(new File([new Uint8Array(1)], 'x.ttf'))).toEqual({
      title: '字体文件大小上限为 60 MB',
    })
    expect(opts.messages?.success).toBeUndefined()
    expect(opts.messages).not.toHaveProperty('failure')

    fireEvent.change(screen.getByDisplayValue('OPPOSans'), { target: { value: '  My Sans  ' } })
    expect(options().fields).toEqual({ familyName: 'My Sans' })
    expect(options().resumeKey).toBe('font:package')
  })

  it('passes the file facts, family name and fields through admin.uploads.create', async () => {
    render(<FontUploadButton />, { wrapper: makeWrapper() })
    selectFile(new File([new Uint8Array(8)], 'OPPOSans.ttf'))
    await screen.findByDisplayValue('OPPOSans')

    const file = new File([new Uint8Array(8)], 'OPPOSans.ttf', { type: 'font/ttf' })
    await act(async () => {
      await options().create?.(file, { familyName: 'OPPOSans' }, new AbortController().signal)
    })

    expect(seam.callsFor('admin.uploads.create')).toEqual([
      {
        kind: 'font',
        familyName: 'OPPOSans',
        file: { fileName: 'OPPOSans.ttf', contentType: 'font/ttf', byteLength: 8 },
      },
    ])
  })

  it('completes through admin.fonts.upload with the upload id', async () => {
    render(<FontUploadButton />, { wrapper: makeWrapper() })
    selectFile(new File([new Uint8Array(8)], 'OPPOSans.ttf'))
    await screen.findByDisplayValue('OPPOSans')

    await act(async () => {
      await options().complete?.(TICKET_ID, { familyName: 'OPPOSans' })
    })
    expect(seam.callsFor('admin.fonts.upload')).toEqual([{ uploadId: TICKET_ID }])
  })

  it('renders UploadStatus with the run actions while the transfer is live', async () => {
    hookMock.uploadState = makeState('uploading')
    render(<FontUploadButton />, { wrapper: makeWrapper() })
    selectFile(new File([new Uint8Array(8)], 'OPPOSans.ttf'))
    await screen.findByDisplayValue('OPPOSans')

    fireEvent.click(screen.getByRole('button', { name: '上传' }))
    expect(hookMock.upload).toHaveBeenCalledWith(expect.any(File))
    expect(await screen.findByText('OPPOSans.ttf')).toBeInTheDocument()
    expect(screen.getByText('上传中…')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '暂停' }))
    expect(hookMock.pause).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(hookMock.cancel).toHaveBeenCalled()
  })

  it('shows the resumable error with the retry action inside the dialog', async () => {
    hookMock.uploadState = makeState('error', {
      error: { message: '存储后端不可用', status: 500, resumable: true, authRequired: false },
    })
    render(<FontUploadButton />, { wrapper: makeWrapper() })
    selectFile(new File([new Uint8Array(8)], 'OPPOSans.ttf'))
    await screen.findByDisplayValue('OPPOSans')

    fireEvent.click(screen.getByRole('button', { name: '上传' }))
    expect(await screen.findByText('上传失败 存储后端不可用')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(hookMock.retry).toHaveBeenCalled()
  })

  it('hands the hook an onStartOver that reopens the file picker for a start-over', async () => {
    hookMock.uploadState = makeState('error', {
      error: { message: '上传已不存在，请重新开始上传。', status: 404, resumable: false, authRequired: false },
    })
    render(<FontUploadButton />, { wrapper: makeWrapper() })
    selectFile(new File([new Uint8Array(8)], 'OPPOSans.ttf'))
    await screen.findByDisplayValue('OPPOSans')

    const clickSpy = vi.spyOn(fileInput(), 'click').mockImplementation(() => undefined)
    act(() => {
      options().onStartOver?.()
    })
    expect(clickSpy).toHaveBeenCalled()
  })

  it('keeps the upload button disabled until a family name is present', async () => {
    render(<FontUploadButton />, { wrapper: makeWrapper() })
    selectFile(new File([new Uint8Array(8)], 'OPPOSans.ttf'))
    const familyInput = await screen.findByDisplayValue('OPPOSans')

    fireEvent.change(familyInput, { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: '上传' })).toBeDisabled()
    expect(hookMock.upload).not.toHaveBeenCalled()
  })

  it('shows the family name captured when the run started on the success screen', async () => {
    render(<FontUploadButton />, { wrapper: makeWrapper() })
    selectFile(new File([new Uint8Array(8)], 'OPPOSans.ttf'))
    await screen.findByDisplayValue('OPPOSans')

    fireEvent.change(screen.getByDisplayValue('OPPOSans'), { target: { value: 'My Sans' } })
    fireEvent.click(screen.getByRole('button', { name: '上传' }))
    expect(hookMock.upload).toHaveBeenCalledWith(expect.any(File))
    expect(await screen.findByText('My Sans')).toBeInTheDocument()

    await act(async () => {
      await options().onSuccess?.({ font: { id: 'f1' } })
    })
    expect(await screen.findByText('「My Sans」已添加到网站字体库。')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('My Sans')).not.toBeInTheDocument()
  })

  it('keeps the captured family name when a completion retried after start() rejected succeeds', async () => {
    render(<FontUploadButton />, { wrapper: makeWrapper() })
    selectFile(new File([new Uint8Array(8)], 'OPPOSans.ttf'))
    await screen.findByDisplayValue('OPPOSans')

    fireEvent.change(screen.getByDisplayValue('OPPOSans'), { target: { value: 'My Sans' } })
    hookMock.upload.mockResolvedValueOnce(false)
    fireEvent.click(screen.getByRole('button', { name: '上传' }))
    expect(await screen.findByText('My Sans')).toBeInTheDocument()

    await act(async () => {
      await options().onSuccess?.({ font: { id: 'f1' } })
    })
    expect(await screen.findByText('「My Sans」已添加到网站字体库。')).toBeInTheDocument()
  })
})

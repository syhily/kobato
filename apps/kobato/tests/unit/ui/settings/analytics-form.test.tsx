// @vitest-environment happy-dom

import type { UploadPhase, UploadState } from '@kobato/sdk/browser/resumable-upload'
import type { ReactElement } from 'react'

import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { fireEvent, render, screen } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'

function renderUi(ui: ReactElement) {
  return render(wrapWithI18n(<BlogSettingsProvider value={TEST_BLOG_SETTINGS_BUNDLE}>{ui}</BlogSettingsProvider>))
}
import type { AnalyticsSettings } from '@kobato/api/floor/settings/types'
import type { Mock } from 'vitest'

import { BlogSettingsProvider } from '@kobato/sdk/document/blog-settings-context'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { installStubKobato, type StubbedKobato } from '@tests/utils/stub-kobato'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { UseFileUploadOptions } from '@/ui/design/lib/use-file-upload'

typedQueryMocks()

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

const useFileUploadMod = await import('@/ui/design/lib/use-file-upload')
vi.spyOn(useFileUploadMod, 'useFileUpload').mockImplementation(
  unsafeCast<typeof useFileUploadMod.useFileUpload>((options: UseFileUploadOptions) => {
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
  }),
)

afterAll(() => {
  vi.restoreAllMocks()
})

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'

import { AnalyticsForm } from '@/ui/settings/AnalyticsForm'

const analytics: AnalyticsSettings = {
  analytics: { trackAdmin: false, keepBotRows: false, geoipAutoUpdate: true },
}

const TICKET_ID = '00000000-0000-4000-8000-000000000001'

let seam: StubbedKobato

function options(): UseFileUploadOptions {
  if (!hookMock.options) {
    throw new Error('useFileUpload was not called')
  }
  return hookMock.options
}

function makeState(phase: UploadPhase): UploadState {
  return {
    phase,
    fileName: 'GeoLite2-City.mmdb',
    totalBytes: 8,
    sentBytes: 4,
    percent: 50,
    attempt: 0,
    retryAt: null,
    bytesPerSecond: null,
    reloadResumable: true,
    uploadId: TICKET_ID,
    error: null,
  }
}

beforeEach(() => {
  hookMock.options = undefined
  hookMock.upload.mockReset()
  hookMock.upload.mockResolvedValue(true)
  hookMock.pending = false
  hookMock.uploadState = null
  seam = installStubKobato({
    'admin.uploads.create': () => ({
      id: TICKET_ID,
      uploadUrl: `http://kobato.test/rpc/tus/admin/${TICKET_ID}`,
      chunkSize: 1024,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    }),
    'admin.geoip.upload': () => ({ database: { version: '2026.01' } }),
  })
})

describe('AnalyticsForm MaxMind upload wiring', () => {
  it('hands the MaxMind row the shared tus options', () => {
    renderUi(<AnalyticsForm analytics={analytics} />)
    const opts = options()
    expect(opts.kind).toBe('maxmind')
    expect(opts.resumeKey).toBe('maxmind:database')
    expect(opts.create).toEqual(expect.any(Function))
    expect(opts.complete).toEqual(expect.any(Function))
    expect(opts.fields).toBeUndefined()
    expect(opts.accept).toEqual(['.mmdb'])
    expect(opts.maxBytes).toBe(100 * 1024 * 1024)
    expect(opts.messages?.invalidType).toEqual({
      title: '文件类型错误',
      description: '仅支持 .mmdb 格式的 MaxMind 数据库文件',
    })
    expect(opts.messages?.tooLarge?.(new File([new Uint8Array(1)], 'x.mmdb'))).toEqual({
      title: '文件过大',
      description: 'MaxMind 数据库文件大小上限为 100 MB',
    })
    expect(opts.messages?.success).toBe('MaxMind 数据库已上传')
  })

  it('passes the file facts through admin.uploads.create', async () => {
    renderUi(<AnalyticsForm analytics={analytics} />)
    const file = new File([new Uint8Array(8)], 'GeoLite2-City.mmdb', { type: 'application/octet-stream' })
    await options().create?.(file, {}, new AbortController().signal)
    expect(seam.callsFor('admin.uploads.create')).toEqual([
      {
        kind: 'maxmind',
        file: { fileName: 'GeoLite2-City.mmdb', contentType: 'application/octet-stream', byteLength: 8 },
      },
    ])
  })

  it('completes through admin.geoip.upload with the upload id', async () => {
    renderUi(<AnalyticsForm analytics={analytics} />)
    await options().complete?.(TICKET_ID, {})
    expect(seam.callsFor('admin.geoip.upload')).toEqual([{ uploadId: TICKET_ID }])
  })

  it('sends the selected file through the choreography', () => {
    renderUi(<AnalyticsForm analytics={analytics} />)
    const file = new File([new Uint8Array(8)], 'GeoLite2-City.mmdb')
    fireEvent.change(screen.getByLabelText('选择 MaxMind 数据库文件'), { target: { files: [file] } })
    expect(hookMock.upload).toHaveBeenCalledWith(file)
  })

  it('renders the run actions from UploadStatus while a transfer is live', () => {
    hookMock.uploadState = makeState('uploading')
    renderUi(<AnalyticsForm analytics={analytics} />)
    fireEvent.click(screen.getByRole('button', { name: '暂停' }))
    expect(hookMock.pause).toHaveBeenCalledTimes(1)
  })

  it('disables the button and shows progress copy while pending', () => {
    hookMock.pending = true
    renderUi(<AnalyticsForm analytics={analytics} />)
    expect(screen.getByRole('button', { name: '上传中…' })).toBeDisabled()
  })
})

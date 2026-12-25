// @vitest-environment happy-dom

import type { UploadState } from '@kobato/sdk/browser/resumable-upload'
import type { Mock } from 'vitest'

import { fireEvent, screen } from '@testing-library/react'
import { renderWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato, type StubbedKobato } from '@tests/utils/stub-kobato'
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

const revalidate = vi.hoisted(() => vi.fn())

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router')
  return {
    ...actual,
    useRevalidator: () => ({ revalidate, state: 'idle' }),
  }
})

const useFileUploadMod = await import('@/ui/design/lib/use-file-upload')
vi.spyOn(useFileUploadMod, 'useFileUpload').mockImplementation(
  testFixture<typeof useFileUploadMod.useFileUpload>((options: UseFileUploadOptions) => {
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
        pending: [],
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

import { testFixture } from '@kobato/api/tests/utils/type-fixture'

import { BrandingView } from '@/ui/branding/BrandingView'

const TICKET_ID = '00000000-0000-4000-8000-000000000001'

let seam: StubbedKobato

function optionsForSlot(slot: string): UseFileUploadOptions {
  const options = hookMock.calls.find((o) => o.fields?.slot === slot)
  if (!options) {
    throw new Error(`no useFileUpload call recorded for slot ${slot}`)
  }
  return options
}

beforeEach(() => {
  hookMock.calls.length = 0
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
    'admin.branding.upload': () => ({ slot: 'logoSvg', ref: { etag: 'sha-1' } }),
  })
})

describe('BrandingView upload wiring', () => {
  it('hands each branding slot the shared tus options', () => {
    renderWithI18n(<BrandingView branding={null} />)
    const expectations = [
      { slot: 'faviconSvg', accept: ['.svg'], maxBytes: 50 * 1024 },
      { slot: 'logoSvg', accept: ['.svg'], maxBytes: 100 * 1024 },
      { slot: 'openGraph', accept: ['.png'], maxBytes: 600 * 1024 },
    ]
    for (const expected of expectations) {
      const options = optionsForSlot(expected.slot)
      expect(options.kind).toBe('branding')
      expect(options.resumeKey).toBe(`branding:${expected.slot}`)
      expect(options.fields).toEqual({ slot: expected.slot })
      expect(options.accept).toEqual(expected.accept)
      expect(options.maxBytes).toBe(expected.maxBytes)
      expect(options.create).toEqual(expect.any(Function))
      expect(options.complete).toEqual(expect.any(Function))
    }
    expect(optionsForSlot('logoSvg').messages?.invalidType).toEqual({
      title: '文件类型错误',
      description: '请选择 .svg 格式的文件',
    })
    expect(optionsForSlot('logoSvg').messages?.success).toBe('Logo SVG（浅色主题） 已上传')
  })

  it('passes the file facts and slot through admin.uploads.create', async () => {
    renderWithI18n(<BrandingView branding={null} />)
    const file = new File([new Uint8Array(8)], 'logo.svg', { type: 'image/svg+xml' })
    await optionsForSlot('logoSvg').create?.(file, { slot: 'logoSvg' }, new AbortController().signal)
    expect(seam.callsFor('admin.uploads.create')).toEqual([
      {
        kind: 'branding',
        slot: 'logoSvg',
        file: { fileName: 'logo.svg', contentType: 'image/svg+xml', byteLength: 8 },
      },
    ])
  })

  it('completes through admin.branding.upload with the upload id', async () => {
    renderWithI18n(<BrandingView branding={null} />)
    await optionsForSlot('logoSvg').complete?.(TICKET_ID, { slot: 'logoSvg' })
    expect(seam.callsFor('admin.branding.upload')).toEqual([{ uploadId: TICKET_ID }])
  })

  it('sends the selected file through the choreography', () => {
    renderWithI18n(<BrandingView branding={null} />)
    const file = new File([new Uint8Array(8)], 'logo.svg', { type: 'image/svg+xml' })
    fireEvent.change(screen.getByLabelText('选择 Logo SVG（浅色主题）'), { target: { files: [file] } })
    expect(hookMock.upload).toHaveBeenCalledWith(file)
  })
})

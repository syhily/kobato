// @vitest-environment happy-dom

import type { UploadKind } from '@kobato/api/contracts/admin/images'
import type { UploadState } from '@kobato/sdk/browser/resumable-upload'
import type { Mock } from 'vitest'

import { fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato, type StubbedKobato } from '@tests/utils/stub-kobato'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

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

vi.mock('@/ui/design/components/image-edit/ImageEditorCanvas', () => ({
  ImageEditorCanvas: ({
    onReady,
  }: {
    onReady: (encoder: () => Promise<{ blob: Blob; width: number; height: number }>) => void
  }) => {
    onReady(async () => ({ blob: new Blob([new Uint8Array(4)], { type: 'image/png' }), width: 4, height: 4 }))
    return <div data-testid="image-editor-canvas-stub" />
  },
}))

const useFileUploadMod = await import('@/ui/design/lib/use-file-upload')
vi.spyOn(useFileUploadMod, 'useFileUpload').mockImplementation(
  testFixture<typeof useFileUploadMod.useFileUpload>((options: UseFileUploadOptions) => {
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

import { UploadImageDialog } from '@/ui/design/components/image-edit/UploadImageDialog'

const TICKET_ID = '00000000-0000-4000-8000-000000000001'

const KIND_CASES: readonly {
  kind: UploadKind
  resumeKey: string
  fields: Record<string, string>
  metadata: Record<string, unknown>
}[] = [
  { kind: { kind: 'generic' }, resumeKey: 'image:generic', fields: {}, metadata: { kind: 'generic' } },
  {
    kind: { kind: 'category', slug: 'life' },
    resumeKey: 'image:category:life',
    fields: { slug: 'life' },
    metadata: { kind: 'category', slug: 'life' },
  },
  {
    kind: { kind: 'friend', host: 'friend.example.com' },
    resumeKey: 'image:friend:friend.example.com',
    fields: { host: 'friend.example.com' },
    metadata: { kind: 'friend', host: 'friend.example.com' },
  },
]

let seam: StubbedKobato

function options(): UseFileUploadOptions {
  if (!hookMock.options) {
    throw new Error('useFileUpload was not called')
  }
  return hookMock.options
}

function makePhotoFile(): File {
  return new File([new Uint8Array(8)], 'photo.png', { type: 'image/png' })
}

function renderDialog(kind: UploadKind, initialFile?: File) {
  return renderWithI18n(
    <UploadImageDialog
      open={true}
      kind={kind}
      onClose={() => undefined}
      onUploaded={() => undefined}
      initialFile={initialFile}
    />,
  )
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
    'admin.images.upload': () => ({ image: { id: 'img_1', storagePath: 'objects/abc.png' } }),
  })
})

describe('UploadImageDialog upload wiring', () => {
  it('hands each image kind the shared options with a per-kind resume key', async () => {
    for (const expected of KIND_CASES) {
      const view = renderDialog(expected.kind, makePhotoFile())
      await screen.findByTestId('image-editor-canvas-stub')
      expect(options().kind).toBe('image')
      expect(options().resumeKey).toBe(expected.resumeKey)
      expect(options().fields).toEqual(expected.fields)
      expect(options().create).toEqual(expect.any(Function))
      expect(options().complete).toEqual(expect.any(Function))
      view.unmount()
    }
  })

  it('passes the file facts and kind metadata through admin.uploads.create', async () => {
    for (const expected of KIND_CASES) {
      const view = renderDialog(expected.kind, makePhotoFile())
      await screen.findByTestId('image-editor-canvas-stub')
      await options().create?.(makePhotoFile(), options().fields ?? {}, new AbortController().signal)
      view.unmount()
    }
    expect(seam.callsFor('admin.uploads.create')).toEqual(
      KIND_CASES.map((expected) => ({
        kind: 'image',
        metadata: expected.metadata,
        file: { fileName: 'photo.png', contentType: 'image/png', byteLength: 8 },
      })),
    )
  })

  it('flows the trimmed note into the create metadata', async () => {
    renderDialog({ kind: 'category', slug: 'life' }, makePhotoFile())
    await screen.findByTestId('image-editor-canvas-stub')
    fireEvent.change(screen.getByLabelText('备注（可选）'), { target: { value: '  摄于北海公园  ' } })
    await options().create?.(makePhotoFile(), options().fields ?? {}, new AbortController().signal)
    expect(seam.callsFor('admin.uploads.create')).toEqual([
      {
        kind: 'image',
        metadata: { kind: 'category', slug: 'life', note: '摄于北海公园' },
        file: { fileName: 'photo.png', contentType: 'image/png', byteLength: 8 },
      },
    ])
  })

  it('completes through admin.images.upload with the upload id', async () => {
    renderDialog({ kind: 'generic' }, makePhotoFile())
    await screen.findByTestId('image-editor-canvas-stub')
    await options().complete?.(TICKET_ID, {})
    expect(seam.callsFor('admin.images.upload')).toEqual([{ uploadId: TICKET_ID }])
  })

  it('sends the selected file through the encoder choreography', async () => {
    renderDialog({ kind: 'generic' })
    fireEvent.change(screen.getByLabelText('选择图片文件'), { target: { files: [makePhotoFile()] } })
    await screen.findByTestId('image-editor-canvas-stub')
    fireEvent.submit(screen.getByRole('button', { name: '上传' }).closest('form')!)
    await waitFor(() => expect(hookMock.upload).toHaveBeenCalledTimes(1))
    expect(hookMock.upload).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'photo.png', type: 'image/png', size: 4 }),
    )
  })
})

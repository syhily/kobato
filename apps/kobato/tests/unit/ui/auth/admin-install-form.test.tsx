// @vitest-environment happy-dom

import type { Mock } from 'vitest'

import { DocumentFactsProvider } from '@kobato/sdk/document/document-facts-context'
import { fireEvent, render, screen } from '@testing-library/react'
import { TEST_DOCUMENT_FACTS } from '@tests/utils/document-facts'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato, type StubbedKobato } from '@tests/utils/stub-kobato'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { UseFileUploadOptions } from '@/ui/design/lib/use-file-upload'

const hookMock = vi.hoisted(() => {
  const state: {
    options: UseFileUploadOptions | undefined
    upload: Mock
    pending: boolean
  } = {
    options: undefined,
    upload: vi.fn(),
    pending: false,
  }
  return state
})

const useFileUploadMod = await import('@/ui/design/lib/use-file-upload')
vi.spyOn(useFileUploadMod, 'useFileUpload').mockImplementation(
  testFixture<typeof useFileUploadMod.useFileUpload>((options: UseFileUploadOptions) => {
    hookMock.options = options
    return {
      upload: hookMock.upload,
      pending: hookMock.pending,
      state: null,
      pendingUploads: [],
      pause: vi.fn(),
      resume: vi.fn(),
      cancel: vi.fn(),
      retry: vi.fn(),
      discard: vi.fn(),
      status: {
        state: null,
        pendingUploads: [],
        actions: {},
      },
    }
  }),
)

afterAll(() => {
  vi.restoreAllMocks()
})

import { testFixture } from '@kobato/api/tests/utils/type-fixture'

import { AdminInstallForm } from '@/ui/auth/AdminInstallForm'

const TICKET_ID = '00000000-0000-4000-8000-000000000001'

let seam: StubbedKobato

function renderForm() {
  const router = createMemoryRouter([{ path: '/', element: <AdminInstallForm /> }], { initialEntries: ['/'] })
  return render(
    <DocumentFactsProvider value={TEST_DOCUMENT_FACTS}>
      {wrapWithI18n(<RouterProvider router={router} />)}
    </DocumentFactsProvider>,
  )
}

function options(): UseFileUploadOptions {
  if (!hookMock.options) {
    throw new Error('useFileUpload was not called')
  }
  return hookMock.options
}

beforeEach(() => {
  hookMock.options = undefined
  hookMock.upload.mockReset()
  hookMock.upload.mockResolvedValue(true)
  hookMock.pending = false
  seam = installStubKobato({
    'account.setup.uploads.create': () => ({
      id: TICKET_ID,
      uploadUrl: `http://kobato.test/rpc/tus/account/setup/${TICKET_ID}`,
      chunkSize: 1024,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    }),
    'account.setup.restore': () => ({ status: 'restarting' }),
  })
})

describe('AdminInstallForm restore upload wiring', () => {
  it('hands the setup restore the account-setup scope with the stable setup:restore key', () => {
    renderForm()
    fireEvent.click(screen.getByRole('button', { name: '从备份恢复' }))

    const opts = options()
    expect(opts.kind).toBe('setupBackup')
    expect(opts.scope).toBe('account-setup')
    expect(opts.resumeKey).toBe('setup:restore')
    expect(opts.messages).toBeUndefined()
  })

  it('keeps the password out of the create call and the resume intent', async () => {
    renderForm()
    fireEvent.click(screen.getByRole('button', { name: '从备份恢复' }))

    const file = new File([new Uint8Array(8)], 'backup.db.gz', { type: 'application/gzip' })
    await options().create?.(file, { password: 'secret' }, new AbortController().signal)

    expect(seam.callsFor('account.setup.uploads.create')).toEqual([
      {
        kind: 'setupBackup',
        file: { fileName: 'backup.db.gz', contentType: 'application/gzip', byteLength: 8 },
      },
    ])
  })

  it('passes the password only to the completion call', async () => {
    renderForm()
    fireEvent.click(screen.getByRole('button', { name: '从备份恢复' }))

    await options().complete?.(TICKET_ID, { password: 'secret' })

    expect(seam.callsFor('account.setup.restore')).toEqual([{ uploadId: TICKET_ID, password: 'secret' }])
    expect(seam.callsFor('account.setup.uploads.create')).toEqual([])
  })
})

// @vitest-environment happy-dom
import type { UploadState } from '@kobato/sdk/browser/resumable-upload'
import type { StoredUploadRecord } from '@kobato/sdk/browser/resumable-upload-model'

import { render, screen } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { describe, expect, it } from 'vitest'

import {
  RestoreProgressPanel,
  type RestoreStep,
  type RestoreUploadPanel,
} from '@/ui/settings/backup/RestoreProgressPanel'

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

function record(): StoredUploadRecord {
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
  }
}

const ACTIONS = {
  pause: () => undefined,
  resume: () => undefined,
  cancel: () => undefined,
  retry: () => undefined,
  discard: () => undefined,
}

function uploadPanel(overrides: Partial<RestoreUploadPanel> = {}): RestoreUploadPanel {
  return {
    state: state(),
    pending: [record()],
    actions: ACTIONS,
    ...overrides,
  }
}

function renderPanel(current: RestoreStep, upload?: RestoreUploadPanel) {
  return render(
    wrapWithI18n(
      <RestoreProgressPanel current={current} percent={null} hasDecrypt={current !== 'uploading'} upload={upload} />,
      { locale: 'en-US' },
    ),
  )
}

function hasLiveRegionAncestor(element: Element): boolean {
  let ancestor = element.parentElement
  while (ancestor !== null) {
    if (ancestor.getAttribute('role') === 'status' || ancestor.hasAttribute('aria-live')) {
      return true
    }
    ancestor = ancestor.parentElement
  }
  return false
}

describe('ui/settings/backup/RestoreProgressPanel live region scope', () => {
  it('announces only the step label and keeps the upload name, bar and byte counts outside live regions', () => {
    renderPanel('uploading', uploadPanel())

    const liveRegions = screen.getAllByRole('status')
    expect(liveRegions).toHaveLength(2)

    const stepLabel = screen
      .getAllByText('Upload the backup file')
      .find((node) => node.getAttribute('role') === 'status')!
    expect(stepLabel.className).toBe('sr-only')
    expect(stepLabel.textContent).toBe('Upload the backup file')

    const uploadLive = screen.getByText('Uploading…')!.closest('[role="status"]')!
    expect(uploadLive.textContent).toBe('Uploading…')
    expect(stepLabel.contains(uploadLive)).toBe(false)
    expect(hasLiveRegionAncestor(uploadLive)).toBe(false)

    const progressbar = screen.getByRole('progressbar')
    expect(stepLabel.contains(progressbar)).toBe(false)
    expect(uploadLive.contains(progressbar)).toBe(false)
    expect(screen.getByText('backup.zip was interrupted at 50%. Choose the same file to resume.')).toBeInTheDocument()
  })

  it('updates the sr-only step announcement as the restore advances past the upload', () => {
    const { rerender } = renderPanel('decrypting')
    const stepLabel = screen.getAllByText('Decrypt the backup').find((node) => node.getAttribute('role') === 'status')
    expect(stepLabel).toBeInTheDocument()
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.queryByText('Uploading…')).toBeNull()

    rerender(
      wrapWithI18n(
        <RestoreProgressPanel current="restarting" percent={null} hasDecrypt={true} upload={uploadPanel()} />,
        { locale: 'en-US' },
      ),
    )
    const restartLabel = screen
      .getAllByText('Wait for the service to restart')
      .find((node) => node.getAttribute('role') === 'status')
    expect(restartLabel).toBeInTheDocument()
  })
})

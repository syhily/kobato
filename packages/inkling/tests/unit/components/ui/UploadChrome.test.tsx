import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { MediaUploader } from '../../../../src/components/ui/MediaUploader'
import { UploadingOverlay, UploadingPanel, UploadPlaceholder } from '../../../../src/components/ui/UploadChrome'

function progressBarValue(root: HTMLElement): string | null {
  const bar = root.querySelector<HTMLDivElement>('[role="progressbar"] > div')
  return bar?.style.getPropertyValue('--progress') ?? null
}

describe('UploadChrome progress rendering', () => {
  it('renders the controller progress in the uploading panel', () => {
    const { container } = render(<UploadingPanel progress={37} />)
    const bar = container.querySelector<HTMLDivElement>('[role="progressbar"] > div')
    expect(bar).toBeInTheDocument()
    expect(bar!.className).toContain('w-(--progress)')
    expect(bar!.style.getPropertyValue('--progress')).toBe('37%')
  })

  it('falls back to an empty bar without a progress value', () => {
    const { container } = render(<UploadingPanel />)
    expect(progressBarValue(container)).toBe('0%')
  })

  it('renders each overlay with its own card id and progress', () => {
    render(
      <>
        <UploadingOverlay dataTestId="video-progress" progress={12} />
        <UploadingOverlay dataTestId="gallery-progress" progress={88} />
      </>,
    )
    expect(progressBarValue(screen.getByTestId('video-progress'))).toBe('12%')
    expect(progressBarValue(screen.getByTestId('gallery-progress'))).toBe('88%')
  })

  it('swaps the placeholder for the uploading panel while a transfer runs', () => {
    render(
      <UploadPlaceholder
        desc="Click to upload"
        icon="image"
        inputName="image-input"
        isUploading={true}
        progress={50}
        size="small"
        onFileChange={() => undefined}
      />,
    )
    expect(screen.queryByText('Click to upload')).not.toBeInTheDocument()
    expect(progressBarValue(document.body)).toBe('50%')
  })

  it('labels the placeholder with the upload errors', () => {
    render(
      <UploadPlaceholder
        desc="Click to upload"
        errors={[new Error('File rejected')]}
        errorDataTestId="upload-errors"
        icon="image"
        inputName="image-input"
        size="small"
        onFileChange={() => undefined}
      />,
    )
    expect(screen.getByTestId('upload-errors')).toHaveTextContent('File rejected')
  })

  it('keeps the picker and drives onFileChange while idle', () => {
    const onFileChange = vi.fn()
    render(
      <UploadPlaceholder
        desc="Click to upload"
        icon="image"
        inputName="image-input"
        size="small"
        onFileChange={onFileChange}
      />,
    )
    expect(screen.getByText('Click to upload')).toBeInTheDocument()
    const input = document.querySelector<HTMLInputElement>('input[name="image-input"]')
    expect(input).toBeInTheDocument()
    const file = new File(['x'], 'a.png', { type: 'image/png' })
    fireEvent.change(input!, { target: { files: [file] } })
    expect(onFileChange).toHaveBeenCalledWith([file])
  })

  it('renders the uploading overlay over a filled media card with the card progress', () => {
    const { container } = render(
      <MediaUploader isLoading={true} progress={42} src="https://example.com/a.png" onFileChange={() => undefined} />,
    )
    expect(screen.getByTestId('media-upload-filled')).toBeInTheDocument()
    expect(screen.getByTestId('custom-thumbnail-progress')).toBeInTheDocument()
    expect(progressBarValue(container)).toBe('42%')
  })

  it('shows the media card errors on the empty placeholder', () => {
    render(<MediaUploader errors={[new Error('Too large')]} onFileChange={() => undefined} />)
    expect(screen.getByTestId('media-upload-errors')).toHaveTextContent('Too large')
  })
})

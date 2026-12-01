import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// @vitest-environment happy-dom
import { CommentMarkdownEditor } from '@/ui/design/components/CommentMarkdownEditor'

const previewCall = vi.hoisted(() => ({ fn: vi.fn() }))
const toastSpy = vi.hoisted(() => ({ toastApiError: vi.fn() }))

vi.mock('@kobato/sdk/browser/client', () => ({
  orpc: { public: { comments: { preview: previewCall.fn } } },
}))

vi.mock('@/ui/design/lib/toast-api-error', () => ({
  toastApiError: toastSpy.toastApiError,
}))

function Harness({ initial, disabled }: { initial: string; disabled?: boolean }) {
  const [body, setBody] = useState(initial)
  return wrapWithI18n(
    <CommentMarkdownEditor value={body} onChange={setBody} disabled={disabled} ariaLabel="Comment" />,
    { locale: 'en-US' },
  )
}

describe('comment/CommentMarkdownEditor', () => {
  beforeEach(() => {
    previewCall.fn.mockReset()
    toastSpy.toastApiError.mockReset()
  })

  it('calls onChange as the user types into the textarea', () => {
    render(<Harness initial="hello" />)
    const textarea = screen.getByRole('textbox', { name: 'Comment' })
    fireEvent.change(textarea, { target: { value: 'hello world' } })
    expect(textarea).toHaveValue('hello world')
  })

  it('wraps the textarea selection when a toolbar button is clicked', () => {
    render(<Harness initial="hello world" />)
    const textarea = screen.getByRole('textbox', { name: 'Comment' }) as HTMLTextAreaElement
    textarea.setSelectionRange(0, 5)
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
    expect(textarea).toHaveValue('**hello** world')
    expect(textarea.selectionStart).toBe(2)
    expect(textarea.selectionEnd).toBe(7)
    expect(document.activeElement).toBe(textarea)
  })

  it('restores the selection around the wrapped text after a toolbar action', () => {
    render(<Harness initial="some quoted words" />)
    const textarea = screen.getByRole('textbox', { name: 'Comment' }) as HTMLTextAreaElement
    textarea.setSelectionRange(5, 11)
    fireEvent.click(screen.getByRole('button', { name: 'Italic' }))
    expect(textarea).toHaveValue('some *quoted* words')
    expect(textarea.selectionStart).toBe(6)
    expect(textarea.selectionEnd).toBe(12)
    expect(document.activeElement).toBe(textarea)
  })

  it('disables the toolbar while the preview tab is active', async () => {
    previewCall.fn.mockResolvedValue({ content: '<p>hello</p>' })
    render(<Harness initial="hello" />)
    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }))
    await screen.findByText('hello')
    for (const label of ['Bold', 'Italic', 'Link']) {
      expect(screen.getByRole('button', { name: label })).toBeDisabled()
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Write' }))
    expect(screen.getByRole('button', { name: 'Bold' })).toBeEnabled()
  })

  it('renders the fetched content when the preview tab opens', async () => {
    previewCall.fn.mockResolvedValue({ content: '<p><strong>hello</strong></p>' })
    render(<Harness initial="**hello**" />)
    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }))
    await waitFor(() => expect(previewCall.fn).toHaveBeenCalledWith({ body: '**hello**' }))
    await screen.findByText('hello')
    expect(document.querySelector('.comment-content')?.innerHTML).toContain('<strong>hello</strong>')
  })

  it('does not fetch again when the body did not change since the last preview', async () => {
    previewCall.fn.mockResolvedValue({ content: '<p>hello</p>' })
    render(<Harness initial="hello" />)
    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }))
    await screen.findByText('hello')
    fireEvent.click(screen.getByRole('tab', { name: 'Write' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }))
    expect(previewCall.fn).toHaveBeenCalledTimes(1)
  })

  it('toasts and falls back to the write tab when the preview fails', async () => {
    previewCall.fn.mockRejectedValue(new Error('boom'))
    render(<Harness initial="hello" />)
    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }))
    await waitFor(() => expect(toastSpy.toastApiError).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Write' })).toHaveAttribute('data-active'))
  })

  it('disables the textarea and the toolbar when disabled', () => {
    render(<Harness initial="hello" disabled />)
    expect(screen.getByRole('textbox', { name: 'Comment' })).toBeDisabled()
    for (const label of ['Bold', 'Italic', 'Link']) {
      expect(screen.getByRole('button', { name: label })).toBeDisabled()
    }
  })
})

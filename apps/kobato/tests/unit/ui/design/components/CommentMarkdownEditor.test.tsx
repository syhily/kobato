import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'

// @vitest-environment happy-dom
import { CommentMarkdownEditor } from '@kobato/sdk/document/CommentMarkdownEditor'
import { ORPCError } from '@orpc/server'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { installStubKobato } from '@tests/utils/stub-kobato'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const toastSpy = vi.hoisted(() => ({ toastApiError: vi.fn() }))

vi.mock('@kobato/sdk/document/toast-api-error', () => ({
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
    const textarea = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Comment' })
    textarea.setSelectionRange(0, 5)
    fireEvent.click(screen.getByRole('button', { name: 'Bold' }))
    expect(textarea).toHaveValue('**hello** world')
    expect(textarea.selectionStart).toBe(2)
    expect(textarea.selectionEnd).toBe(7)
    expect(document.activeElement).toBe(textarea)
  })

  it('restores the selection around the wrapped text after a toolbar action', () => {
    render(<Harness initial="some quoted words" />)
    const textarea = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Comment' })
    textarea.setSelectionRange(5, 11)
    fireEvent.click(screen.getByRole('button', { name: 'Italic' }))
    expect(textarea).toHaveValue('some *quoted* words')
    expect(textarea.selectionStart).toBe(6)
    expect(textarea.selectionEnd).toBe(12)
    expect(document.activeElement).toBe(textarea)
  })

  it('disables the toolbar while the preview tab is active', async () => {
    installStubKobato({ 'public.comments.preview': () => ({ content: '<p>hello</p>' }) })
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
    const stub = installStubKobato({ 'public.comments.preview': () => ({ content: '<p><strong>hello</strong></p>' }) })
    render(<Harness initial="**hello**" />)
    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }))
    await waitFor(() => expect(stub.callsFor('public.comments.preview')).toEqual([{ body: '**hello**' }]))
    await screen.findByText('hello')
    expect(document.querySelector('.comment-content')?.innerHTML).toContain('<strong>hello</strong>')
  })

  it('does not fetch again when the body did not change since the last preview', async () => {
    const stub = installStubKobato({ 'public.comments.preview': () => ({ content: '<p>hello</p>' }) })
    render(<Harness initial="hello" />)
    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }))
    await screen.findByText('hello')
    fireEvent.click(screen.getByRole('tab', { name: 'Write' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Preview' }))
    expect(stub.callsFor('public.comments.preview')).toHaveLength(1)
  })

  it('toasts and falls back to the write tab when the preview fails', async () => {
    const descriptor: ErrorMessageDescriptor = {
      messageKey: 'error.api.rateLimited',
    }
    installStubKobato({
      'public.comments.preview': () => {
        throw new ORPCError('TOO_MANY_REQUESTS', { message: 'rate limited', data: { descriptor } })
      },
    })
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

  it('renders write and preview tabs with the xs size typography rather than the default text-sm', () => {
    render(<Harness initial="hello" />)
    for (const name of ['Write', 'Preview']) {
      const tab = screen.getByRole('tab', { name })
      expect(tab.className.split(/\s+/)).toContain('text-xs')
      expect(tab.className.split(/\s+/)).not.toContain('text-sm')
    }
  })
})

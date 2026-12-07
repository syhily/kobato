import { UrlInput } from '@kobato/inkling/components/ui/UrlInput'
import { renderInComposer } from '@kobato/inkling/tests/utils/composer-kit'
import { fireEvent, render, screen } from '@testing-library/react'
import { KEY_ENTER_COMMAND } from 'lexical'
import { describe, expect, it, vi } from 'vitest'
describe('UrlInput', () => {
  it('renders without a surrounding composer context', () => {
    render(<UrlInput dataTestId="url-input" value="https://example.com" />)

    expect(screen.getByTestId('url-input')).toBeInTheDocument()
  })

  it('submits on Enter while the input is focused', async () => {
    const handleUrlSubmit = vi.fn()
    const kit = await renderInComposer({ barePlugins: [] })
    kit.render(<UrlInput dataTestId="url-input" handleUrlSubmit={handleUrlSubmit} value="https://example.com" />)

    fireEvent.keyDown(screen.getByTestId('url-input'), { key: 'Enter' })

    expect(handleUrlSubmit).toHaveBeenCalledTimes(1)
    expect(handleUrlSubmit).toHaveBeenCalledWith('https://example.com')
  })

  it('submits on Enter dispatched from the main editor', async () => {
    const handleUrlSubmit = vi.fn()
    const kit = await renderInComposer({ barePlugins: [] })
    kit.render(<UrlInput dataTestId="url-input" handleUrlSubmit={handleUrlSubmit} value="https://example.com" />)

    kit.editor.dispatchCommand(KEY_ENTER_COMMAND, new KeyboardEvent('keydown', { key: 'Enter' }))

    expect(handleUrlSubmit).toHaveBeenCalledTimes(1)
    expect(handleUrlSubmit).toHaveBeenCalledWith('https://example.com')
  })

  it('closes on Escape', async () => {
    const handleClose = vi.fn()
    const kit = await renderInComposer({ barePlugins: [] })
    kit.render(<UrlInput dataTestId="url-input" handleClose={handleClose} value="https://example.com" />)

    fireEvent.keyDown(screen.getByTestId('url-input'), { key: 'Escape' })

    expect(handleClose).toHaveBeenCalledTimes(1)
  })

  it('renders a close icon instead of a text character in the error state', async () => {
    const kit = await renderInComposer({ barePlugins: [] })
    const host = kit.render(
      <UrlInput
        dataTestId="url-input"
        handleClose={vi.fn()}
        handlePasteAsLink={vi.fn()}
        handleRetry={vi.fn()}
        hasError
        value="notaurl"
      />,
    )

    const closeButton = screen.getByTestId('url-input-error-close')
    expect(closeButton.querySelector('svg')).toBeInTheDocument()
    expect(closeButton).not.toHaveTextContent('✕')
    expect(host.querySelector('.text-grey-400')).toBeInTheDocument()
  })
})

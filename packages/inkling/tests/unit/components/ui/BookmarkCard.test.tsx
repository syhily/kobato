import type { SearchLinksFn } from '@kobato/inkling/hooks/useSearchLinks'
import type { ReactElement } from 'react'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { BookmarkCard, BookmarkIcon } from '@kobato/inkling/components/ui/cards/BookmarkCard'
import { InklingHostIntegrationProvider } from '@kobato/inkling/context/InklingHostIntegrationContext'
import { fireEvent, render, screen } from '@testing-library/react'
import { createEditor } from 'lexical'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

function renderWithSearchLinks(searchLinks: SearchLinksFn, ui: ReactElement) {
  return render(
    <InklingHostIntegrationProvider
      value={{
        fileUploader: { useFileUpload: () => ({ upload: () => Promise.resolve(undefined) }) },
        cardConfig: { searchLinks },
        onError: vi.fn(),
      }}
    >
      {ui}
    </InklingHostIntegrationProvider>,
  )
}

const ink_components_ui_CardCaptionEditor = await import('@kobato/inkling/components/ui/CardCaptionEditor')
vi.spyOn(ink_components_ui_CardCaptionEditor, 'CardCaptionEditor').mockImplementation(
  testFixture<typeof ink_components_ui_CardCaptionEditor.CardCaptionEditor>(() => (
    <div data-testid="card-caption-editor" />
  )),
)

afterAll(() => {
  vi.restoreAllMocks()
})

function createCaptionEditor() {
  return createEditor({ namespace: 'test', onError: () => undefined })
}

describe('BookmarkCard', () => {
  const defaultProps = {
    handleClose: vi.fn(),
    handlePasteAsLink: vi.fn(),
    handleRetry: vi.fn(),
    handleUrlChange: vi.fn(),
    handleUrlSubmit: vi.fn(),
    captionEditor: createCaptionEditor(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders the populated bookmark card when url and title are present', () => {
    render(
      <BookmarkCard
        {...defaultProps}
        url="https://example.com"
        title="Example"
        description="An example bookmark"
        publisher="Example Inc"
        icon="https://example.com/favicon.ico"
        author="Author Name"
        thumbnail="https://example.com/image.png"
      />,
    )

    expect(screen.getByTestId('bookmark-container')).toBeInTheDocument()
    expect(screen.getByTestId('bookmark-title')).toHaveTextContent('Example')
    expect(screen.getByTestId('bookmark-description')).toHaveTextContent('An example bookmark')
    expect(screen.getByTestId('bookmark-publisher')).toHaveTextContent('Example Inc')
    expect(screen.getByTestId('bookmark-author')).toHaveTextContent('Author Name')
    expect(screen.getByTestId('bookmark-thumbnail')).toBeInTheDocument()
    expect(screen.getByTestId('card-caption-editor')).toBeInTheDocument()
  })

  it('hides thumbnail on image error', () => {
    render(
      <BookmarkCard
        {...defaultProps}
        url="https://example.com"
        title="Example"
        thumbnail="https://example.com/broken.png"
      />,
    )

    const thumbnail = screen.getByTestId('bookmark-thumbnail')
    fireEvent.error(thumbnail)
    expect(screen.queryByTestId('bookmark-thumbnail')).not.toBeInTheDocument()
  })

  it('does not render thumbnail when thumbnail prop is missing', () => {
    render(<BookmarkCard {...defaultProps} url="https://example.com" title="Example" />)

    expect(screen.queryByTestId('bookmark-thumbnail-container')).not.toBeInTheDocument()
  })

  it('renders the search-capable field when the host configures searchLinks', () => {
    const searchLinks: SearchLinksFn = vi.fn().mockResolvedValue([])
    renderWithSearchLinks(searchLinks, <BookmarkCard {...defaultProps} urlInputValue="test" />)

    expect(screen.getByTestId('bookmark-url')).toBeInTheDocument()
  })

  it('renders the plain field when searchLinks is not configured', () => {
    render(<BookmarkCard {...defaultProps} urlInputValue="test" />)

    expect(screen.getByTestId('bookmark-url')).toBeInTheDocument()
  })

  it('submits the input value as a plain string on Enter in the plain branch', () => {
    const handleUrlSubmit = vi.fn()
    render(<BookmarkCard {...defaultProps} handleUrlSubmit={handleUrlSubmit} urlInputValue="https://example.com" />)

    fireEvent.keyDown(screen.getByTestId('bookmark-url'), { key: 'Enter' })

    expect(handleUrlSubmit).toHaveBeenCalledTimes(1)
    expect(handleUrlSubmit).toHaveBeenCalledWith('https://example.com')
  })

  it('submits the input value as a plain string on Enter in the search branch', () => {
    const handleUrlSubmit = vi.fn()
    const searchLinks: SearchLinksFn = vi.fn().mockResolvedValue([])
    renderWithSearchLinks(
      searchLinks,
      <BookmarkCard {...defaultProps} handleUrlSubmit={handleUrlSubmit} urlInputValue="https://example.com" />,
    )

    fireEvent.keyDown(screen.getByTestId('bookmark-url'), { key: 'Enter' })

    expect(handleUrlSubmit).toHaveBeenCalledTimes(1)
    expect(handleUrlSubmit).toHaveBeenCalledWith('https://example.com', 'url')
  })

  it('renders loading state when urlError is true', () => {
    render(<BookmarkCard {...defaultProps} urlInputValue="test" urlError={true} isLoading={true} />)

    expect(screen.getByTestId('bookmark-url-loading-container')).toBeInTheDocument()
  })
})

describe('BookmarkIcon', () => {
  it('renders an icon image', () => {
    render(<BookmarkIcon src="https://example.com/favicon.ico" />)
    expect(screen.getByTestId('bookmark-icon')).toHaveAttribute('src', 'https://example.com/favicon.ico')
  })
})

import type { EditorState, LexicalEditor } from 'lexical'

import { CardCaptionEditor } from '@kobato/inkling/components/ui/CardCaptionEditor'
import { ReadOnlyOverlay } from '@kobato/inkling/components/ui/ReadOnlyOverlay'
import { UrlInput } from '@kobato/inkling/components/ui/UrlInput'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { useState } from 'react'
interface BookmarkCardProps {
  author?: string
  handleClose: () => void
  handlePasteAsLink: (href: string) => void
  handleRetry: () => void
  handleUrlChange: (value: string) => void
  handleUrlSubmit: (url: string, type?: string) => void
  url?: string
  urlInputValue?: string
  urlPlaceholder?: string
  thumbnail?: string
  title?: string
  description?: string
  icon?: string
  publisher?: string
  captionEditor: LexicalEditor | null
  captionEditorInitialState?: EditorState
  isSelected?: boolean
  isLoading?: boolean
  urlError?: boolean
}

export function BookmarkCard({
  author,
  handleClose,
  handlePasteAsLink,
  handleRetry,
  handleUrlChange,
  handleUrlSubmit,
  url,
  urlInputValue,
  urlPlaceholder,
  thumbnail,
  title,
  description,
  icon,
  publisher,
  captionEditor,
  captionEditorInitialState,
  isSelected,
  isLoading,
  urlError,
}: BookmarkCardProps) {
  const labels = useInklingLabels()
  const [thumbnailVisible, setThumbnailVisible] = useState(true)

  const handleThumbnailError = () => {
    setThumbnailVisible(false)
  }

  if (url && !urlError && title) {
    return (
      <div>
        <div
          className="not-inkling-prose relative flex min-h-30 w-full rounded-md border border-grey/40 bg-transparent font-sans dark:border-grey/20"
          data-testid="bookmark-container"
        >
          <div
            className="flex grow basis-full flex-col items-start justify-start p-5"
            data-testid="bookmark-text-container"
          >
            <div
              className="text-md leading-normal font-semibold tracking-normal text-grey-900 dark:text-grey-100"
              data-testid="bookmark-title"
            >
              {title}
            </div>
            <div
              className="mt-1 line-clamp-2 max-h-11 overflow-y-hidden text-sm leading-normal font-normal text-grey-800 dark:text-grey-600"
              data-testid="bookmark-description"
            >
              {description}
            </div>
            <div className="mt-5 flex items-center text-sm leading-9 font-medium text-grey-900">
              {icon && <BookmarkIcon src={icon} />}
              <span
                className="max-w-60 truncate leading-6 text-grey-900 dark:text-grey-100"
                data-testid="bookmark-publisher"
              >
                {publisher}
              </span>
              {author && (
                <span
                  className="font-normal text-grey-800 before:mx-1.5 before:text-grey-900 before:content-bullet dark:text-grey-600 dark:before:text-grey-100"
                  data-testid="bookmark-author"
                >
                  {author}
                </span>
              )}
            </div>
          </div>
          {thumbnail && thumbnailVisible && (
            <div className={'relative m-0 min-w-thumb-min grow-1'} data-testid="bookmark-thumbnail-container">
              <img
                alt=""
                className="absolute inset-0 size-full rounded-r-thumb object-cover"
                data-testid="bookmark-thumbnail"
                src={thumbnail}
                onError={handleThumbnailError}
              />
            </div>
          )}
          <ReadOnlyOverlay />
        </div>
        <CardCaptionEditor
          captionEditor={captionEditor}
          captionEditorInitialState={captionEditorInitialState}
          captionPlaceholder={labels['caption.bookmark.placeholder']}
          dataTestId="bookmark-caption"
          isSelected={isSelected}
        />
      </div>
    )
  }

  return (
    <UrlInput
      dataTestId="bookmark-url"
      handleClose={handleClose}
      handlePasteAsLink={handlePasteAsLink}
      handleRetry={handleRetry}
      handleUrlChange={handleUrlChange}
      handleUrlSubmit={handleUrlSubmit}
      hasError={urlError}
      isLoading={isLoading}
      placeholder={urlPlaceholder}
      value={urlInputValue}
    />
  )
}

interface BookmarkIconProps {
  src?: string
}

export function BookmarkIcon({ src }: BookmarkIconProps) {
  return <img alt="" className="mr-2 size-5 shrink-0" data-testid="bookmark-icon" src={src} />
}

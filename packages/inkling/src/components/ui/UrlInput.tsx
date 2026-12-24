import type { ListOptionItem } from '@kobato/document/types/host-integration-config'

import CloseIcon from '@kobato/inkling/assets/icons/inkling-close.svg?react'
import { InputList } from '@kobato/inkling/components/ui/InputList'
import {
  createLinkSuggestionGetItem,
  useLinkDropdownEscape,
  useLinkDropdownOpenedTracking,
} from '@kobato/inkling/components/ui/LinkSuggestionList'
import { useInklingLinkingSettings } from '@kobato/inkling/context/InklingHostIntegrationContext'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { useSearchLinks } from '@kobato/inkling/hooks/useSearchLinks'
import { LexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { COMMAND_PRIORITY_LOW, KEY_ENTER_COMMAND } from 'lexical'
import { type ChangeEvent, type KeyboardEvent, useContext, useEffect, useRef } from 'react'
export interface UrlInputProps {
  dataTestId?: string
  handleClose?: () => void
  handlePasteAsLink?: (href: string) => void
  handleRetry?: () => void
  handleUrlChange?: (value: string) => void
  handleUrlSubmit?: (url: string, type?: string) => void
  hasError?: boolean
  isLoading?: boolean
  placeholder?: string
  value?: string
}

function UrlInputPlugin({ onEnter }: { onEnter?: () => void }) {
  const composerContext = useContext(LexicalComposerContext)
  const editor = composerContext?.[0]

  useEffect(() => {
    if (!editor || !onEnter) {
      return
    }

    return editor.registerCommand(
      KEY_ENTER_COMMAND,
      () => {
        onEnter()
        return false
      },
      COMMAND_PRIORITY_LOW,
    )
  }, [editor, onEnter])

  return null
}

export function UrlInput({
  dataTestId = 'url-input',
  handleClose,
  handlePasteAsLink,
  handleRetry,
  handleUrlChange,
  handleUrlSubmit,
  hasError,
  isLoading,
  placeholder,
  value = '',
}: UrlInputProps) {
  const { searchLinks } = useInklingLinkingSettings()
  const labels = useInklingLabels()
  const searchEnabled = typeof searchLinks === 'function'
  const { isSearching, listOptions } = useSearchLinks(value || '', searchEnabled ? searchLinks : undefined)
  const plainInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    plainInputRef.current?.focus()
  }, [])

  useLinkDropdownOpenedTracking('bookmark', searchEnabled && !value)
  useLinkDropdownEscape(handleClose, { swallow: true })

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    handleUrlChange?.(event.target.value)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.preventDefault()
      event.stopPropagation()
      handleUrlSubmit?.(value)
    }

    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      handleClose?.()
    }
  }

  const onSelectEvent = (selectedItemOrValue: ListOptionItem | string | null, type?: string) => {
    if (selectedItemOrValue === null) {
      return
    }

    const url = typeof selectedItemOrValue === 'string' ? selectedItemOrValue : selectedItemOrValue.value
    handleUrlSubmit?.(url || '', type)
  }

  const handleSearchKeyDown = (event: KeyboardEvent) => {
    if (!event.nativeEvent.isComposing && event.key === 'Enter') {
      const target = event.target
      if (!(target instanceof HTMLInputElement)) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      handleUrlSubmit?.(target.value)
    }
  }

  const getItem = createLinkSuggestionGetItem({ dataTestId, highlightString: value, onSelect: onSelectEvent })

  if (isLoading) {
    return (
      <div
        className="flex w-full items-center justify-center rounded-md border border-grey-300 bg-white p-2 font-sans text-sm leading-snug font-normal text-grey-900 focus-visible:outline-none dark:border-grey-800 dark:bg-grey-900 dark:placeholder:text-grey-800"
        data-testid={`${dataTestId}-loading-container`}
      >
        <div
          className="mr-3 -ml-1 inline-block size-5 animate-spin rounded-full border-4 border-green/20 text-white after:mt-spinner-dot after:block after:size-1 after:rounded-full after:bg-green/70 after:content-empty"
          data-testid={`${dataTestId}-loading-spinner`}
        ></div>
      </div>
    )
  }

  if (hasError) {
    return (
      <div
        className="flex min-w-url-field flex-row items-center justify-between rounded-md border border-grey-300 px-3 py-2 text-sm leading-snug font-normal text-grey-900"
        data-testid={`${dataTestId}-error-container`}
      >
        <div>
          <span className="mr-3" data-testid={`${dataTestId}-error-message`}>
            {labels['url.error.message']}
          </span>
          <button
            className="mr-3 cursor-pointer"
            data-testid={`${dataTestId}-error-retry`}
            type="button"
            onClick={handleRetry}
          >
            <span className="font-semibold underline">{labels['action.retry']}</span>
          </button>
          <button
            className="mr-3 cursor-pointer"
            data-testid={`${dataTestId}-error-pasteAsLink`}
            type="button"
            onClick={() => handlePasteAsLink?.(value)}
          >
            <span className="font-semibold underline">{labels['url.error.pasteAsLink']}</span>
          </button>
        </div>
        {handleClose && (
          <button
            className="ml-2 cursor-pointer p-1"
            data-testid={`${dataTestId}-error-close`}
            type="button"
            onClick={handleClose}
          >
            <CloseIcon className="size-4 stroke-2 text-grey-400" />
          </button>
        )}
      </div>
    )
  }

  if (searchEnabled) {
    return (
      <div className="not-inkling-prose" onKeyDown={handleSearchKeyDown}>
        <InputList
          focusOnMount
          variant="search"
          dataTestId={dataTestId}
          getItem={getItem}
          isLoading={isSearching}
          listOptions={listOptions}
          placeholder={placeholder ?? ''}
          value={value || ''}
          onChange={(inputValue) => handleUrlChange?.(inputValue)}
          onSelect={onSelectEvent}
        />
      </div>
    )
  }

  return (
    <div className="flex w-full items-center rounded-md border border-grey-300 bg-white px-3 py-2 text-sm leading-snug font-normal text-grey-900 focus-within:border-green focus-within:bg-white focus-within:shadow-focus-ring focus-visible:outline-none dark:border-grey-800 dark:bg-grey-900 dark:placeholder:text-grey-800">
      <UrlInputPlugin onEnter={handleUrlSubmit ? () => handleUrlSubmit(value) : undefined} />
      <input
        ref={plainInputRef}
        className="w-full bg-transparent text-sm outline-none"
        data-testid={dataTestId}
        placeholder={placeholder ?? labels['url.paste.placeholder']}
        type="text"
        value={value ?? ''}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
      />
      {handleClose && (
        <button className="ml-2 cursor-pointer" data-testid={`${dataTestId}-close`} type="button" onClick={handleClose}>
          ✕
        </button>
      )}
    </div>
  )
}

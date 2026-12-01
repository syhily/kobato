import type { ListOptionItem } from '@kobato/document/types/host-integration-config'

import CloseIcon from '@kobato/inkling/assets/icons/inkling-close.svg?react'
import {
  LinkSuggestionList,
  useLinkDropdownEscape,
  useLinkDropdownOpenedTracking,
} from '@kobato/inkling/components/ui/LinkSuggestionList'
import { useInklingLinkingSettings } from '@kobato/inkling/context/InklingHostIntegrationContext'
import { useClickOutside } from '@kobato/inkling/hooks/useClickOutside'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { useSearchLinks } from '@kobato/inkling/hooks/useSearchLinks'
import {
  type KeyboardEvent,
  type ChangeEvent,
  type InputEvent,
  type MouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
interface LinkInputProps {
  href?: string
  update: (href: string, type?: string) => void
  cancel: () => void
}

export function LinkInput({ href, update, cancel }: LinkInputProps) {
  const { searchLinks } = useInklingLinkingSettings()
  const labels = useInklingLabels()
  const [_href, setHref] = useState<string | undefined>(href)
  const searchEnabled = typeof searchLinks === 'function'
  const { isSearching, listOptions } = useSearchLinks(_href || '', searchEnabled ? searchLinks : undefined)

  const inputRef = useRef<HTMLInputElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)

  const testId = 'link-input'

  useLinkDropdownOpenedTracking('text', searchEnabled)

  const [prevHref, setPrevHref] = useState(href)
  if (prevHref !== href) {
    setPrevHref(href)
    setHref(href)
  }

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useClickOutside(true, containerRef, () => cancel())
  useLinkDropdownEscape(cancel)

  const onItemSelected = (item: ListOptionItem) => {
    update(item.value || '', item.type)
  }

  const showSuggestions = searchEnabled && (isSearching || (listOptions && !!listOptions.length))

  const handleContainerKeyDownCapture = useCallback(
    (event: KeyboardEvent) => {
      if (event.key !== 'Enter') {
        return
      }

      const target = event.target
      if (!(target instanceof HTMLInputElement) || target.dataset.inklingLinkInput === undefined) {
        return
      }

      event.preventDefault()
      event.stopPropagation()
      update(target.value || '')
    },
    [update],
  )

  const inputElement = searchEnabled ? (
    <input
      ref={inputRef}
      className="my-1 h-auto w-full rounded-md border border-transparent bg-grey-100 px-4 py-2 text-left text-sm leading-snug font-medium text-black placeholder:text-sm placeholder:leading-snug placeholder:font-medium placeholder:text-grey-500 focus:border-green focus:bg-white focus:shadow-focus-ring dark:border-grey-800/80 dark:bg-grey-900 dark:text-white dark:selection:bg-grey-600/40 dark:selection:text-grey-100 dark:focus:border-green dark:focus:bg-grey-900"
      data-testid={testId}
      name="link-input"
      placeholder={labels['link.search.placeholder']}
      value={_href ?? ''}
      data-inkling-link-input
      onChange={(e: ChangeEvent<HTMLInputElement>) => {
        setHref(e.target.value)
      }}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          update(e.currentTarget.value || '')
        }
      }}
    />
  ) : (
    <input
      ref={inputRef}
      className="mb-hairline h-8 w-full pl-3 leading-loose text-grey-900 selection:bg-grey/40 dark:bg-grey-950 dark:text-grey-300 dark:selection:bg-grey-800/40 dark:selection:text-grey-100"
      data-testid={testId}
      name="link-input"
      placeholder={labels['link.input.placeholder']}
      value={_href}
      data-inkling-link-input
      onInput={(e: InputEvent<HTMLInputElement>) => {
        setHref(e.currentTarget.value)
      }}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          update(e.currentTarget.value || '')
        }
      }}
    />
  )

  return (
    <div
      ref={containerRef}
      className={
        searchEnabled
          ? 'relative m-0 flex w-full flex-col rounded-lg bg-white p-1 px-2 font-sans text-sm font-medium shadow-md dark:bg-grey-950'
          : 'relative m-0 flex items-center justify-evenly gap-1 rounded-lg bg-white p-1 font-sans text-md font-normal text-black shadow-md dark:bg-grey-950'
      }
      onKeyDownCapture={searchEnabled ? handleContainerKeyDownCapture : undefined}
    >
      {inputElement}

      {!searchEnabled && !!_href && (
        <button
          aria-label={labels['aria.close']}
          className="absolute right-3 cursor-pointer"
          type="button"
          onClick={(e: MouseEvent) => {
            e.stopPropagation()
            setHref('')
            inputRef.current?.focus()
          }}
        >
          <CloseIcon className="size-4 stroke-2 text-grey" />
        </button>
      )}

      {showSuggestions && (
        <LinkSuggestionList
          dataTestId={testId}
          groups={listOptions}
          highlightString={_href}
          isLoading={isSearching}
          showLoadingItem={true}
          onSelect={onItemSelected}
        />
      )}
    </div>
  )
}

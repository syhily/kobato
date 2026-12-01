import type { ChangeEvent, KeyboardEvent } from 'react'

import CloseIcon from '@kobato/inkling/assets/icons/inkling-close.svg?react'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { useEffect, useRef } from 'react'

export const Input = ({
  value,
  onChange,
  onClear,
  onKeyDown,
}: {
  value?: string
  onChange?: (e: ChangeEvent<HTMLInputElement>) => void
  onClear?: () => void
  onKeyDown?: (e: KeyboardEvent) => void
}) => {
  const labels = useInklingLabels()
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  return (
    <div className="relative m-0 flex items-center justify-evenly gap-1 rounded-lg bg-white font-sans text-md font-normal text-black shadow-md dark:bg-grey-950">
      <input
        ref={inputRef}
        autoComplete="off"
        className={`mb-hairline h-auto w-full bg-white py-1 pr-9 pl-3 leading-loose font-normal text-grey-900 selection:bg-grey/40 dark:bg-grey-950 dark:text-grey-100 dark:placeholder:text-grey-800 ${value ? 'rounded-t rounded-b-none' : 'rounded'}`}
        data-testid="snippet-name"
        placeholder={labels['snippet.name.placeholder']}
        value={value ?? ''}
        data-1p-ignore
        onChange={onChange}
        onKeyDown={onKeyDown}
      />
      <button
        aria-label={labels['aria.close']}
        className="absolute right-3 cursor-pointer"
        type="button"
        onClick={onClear}
      >
        <CloseIcon className="size-3 stroke-2 text-grey" />
      </button>
    </div>
  )
}

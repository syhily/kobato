import { type ChangeEvent, type InputHTMLAttributes, useCallback, useEffect, useRef, useState } from 'react'
export const INPUT_CLASSES =
  'h-9 rounded-lg border border-grey-100 bg-grey-100 dark:bg-grey-900 dark:border-transparent dark:focus:border-green dark:hover:bg-grey-925 dark:focus:bg-grey-925 transition-colors px-3 py-1.5 font-sans text-sm font-normal text-grey-900 focus:border-green focus:bg-white focus:shadow-focus-ring focus-visible:outline-none dark:text-white dark:selection:bg-grey-800 placeholder:text-grey-500 md:h-9.5 md:py-2 dark:placeholder:text-grey-700'

export const SEARCH_INPUT_CLASSES =
  'w-full rounded-md border border-grey-300 p-2 font-sans text-sm font-normal leading-snug text-grey-900 placeholder:text-sm placeholder:font-medium placeholder:leading-snug placeholder:text-grey-500 focus-visible:outline-none dark:border-grey-800 dark:bg-grey-950 dark:text-grey-100 dark:placeholder:text-grey-800'

export function Input({
  focusOnMount,
  variant,
  dataTestId,
  value,
  onChange,
  ...props
}: {
  focusOnMount?: boolean
  variant?: 'default' | 'search'
  dataTestId?: string
  value?: string
  onChange?: (e: ChangeEvent<HTMLInputElement>) => void
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'autoFocus' | 'className'>) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [localValue, setLocalValue] = useState(value ?? '')

  const [prevValue, setPrevValue] = useState(value)
  if (prevValue !== value) {
    setPrevValue(value)
    setLocalValue(value ?? '')
  }

  const onChangeWrapper = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      setLocalValue(e.target.value)

      if (onChange) {
        onChange(e)
      }
    },
    [onChange],
  )

  useEffect(() => {
    if (focusOnMount) {
      inputRef.current?.focus()
    }
  }, [focusOnMount])

  return (
    <>
      <div className="relative">
        <input
          ref={inputRef}
          className={`relative w-full ${variant === 'search' ? SEARCH_INPUT_CLASSES : INPUT_CLASSES}`}
          data-testid={dataTestId}
          value={localValue}
          onChange={onChangeWrapper}
          {...props}
        />
      </div>
    </>
  )
}

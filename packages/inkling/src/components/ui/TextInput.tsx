import type { InputHTMLAttributes, ChangeEvent } from 'react'

import { cx } from '@kobato/inkling/utils/cx'
import { useEffect, useRef } from 'react'
export const CAPTION_INPUT_CLASSES =
  'not-inkling-prose w-full bg-transparent px-9 text-center font-sans text-sm leading-relaxed font-normal tracking-wide text-grey-800 placeholder:text-grey-500 dark:text-grey-500 dark:placeholder:text-grey-800'

export interface TextInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'placeholder' | 'readOnly' | 'disabled' | 'maxLength' | 'name' | 'className' | 'autoFocus'
> {
  value?: string
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void
  placeholder?: string
  readOnly?: boolean
  disabled?: boolean
  maxLength?: string | number
  name?: string
  className?: string
  variant?: 'caption'
  focusOnMount?: boolean
  'data-testid'?: string
  'data-inkling-dnd-disabled'?: boolean | string
  'data-inkling-file-card'?: boolean | string
}

export function TextInput({
  value,
  onChange,
  placeholder,
  readOnly,
  disabled,
  maxLength,
  name,
  className,
  variant,
  focusOnMount,
  'data-testid': dataTestId,
  ...props
}: TextInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const parsedMaxLength = maxLength === undefined || maxLength === '' ? undefined : Number(maxLength)

  useEffect(() => {
    if (focusOnMount) {
      inputRef.current?.focus()
    }
  }, [focusOnMount])

  return (
    <input
      ref={inputRef}
      className={cx(variant === 'caption' && CAPTION_INPUT_CLASSES, className)}
      data-testid={dataTestId}
      disabled={disabled}
      maxLength={parsedMaxLength !== undefined && Number.isFinite(parsedMaxLength) ? parsedMaxLength : undefined}
      name={name}
      placeholder={placeholder}
      readOnly={readOnly}
      type="text"
      value={value ?? ''}
      onChange={onChange}
      {...props}
    />
  )
}

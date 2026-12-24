import type { ChangeEvent } from 'react'

import { Button } from '@kobato/inkling/components/ui/Button'
import { cx } from '@kobato/inkling/utils/cx'

export function SubscribeForm({
  dataTestId,
  placeholder,
  value,
  buttonSize,
  buttonText,
  onChange,
  onFocus,
  onBlur,
  disabled,
}: {
  dataTestId?: string
  placeholder?: string
  value?: string
  buttonSize?: 'small' | 'medium' | 'large'
  buttonText?: string
  onChange?: (e: ChangeEvent<HTMLInputElement>) => void
  onFocus?: () => void
  onBlur?: () => void
  disabled?: boolean
}) {
  const onChangeWrapper = (e: ChangeEvent<HTMLInputElement>) => {
    if (onChange) {
      onChange(e)
    }
  }

  return (
    <div
      className={cx(
        'relative flex rounded-md border border-grey-500/30 bg-white',
        buttonSize === 'large' ? 'p-0.75' : 'p-0.5',
      )}
    >
      <input
        className={cx(
          'relative w-full bg-white px-4 py-2 font-sans font-normal text-grey-900 focus-visible:outline-none',
          buttonSize === 'small' && 'h-10 text-md leading-10',
          buttonSize === 'medium' && 'h-11 text-ui-lg leading-11',
          buttonSize === 'large' && 'h-12 text-lg leading-12',
        )}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        tabIndex={disabled ? -1 : undefined}
        onBlur={onBlur}
        onChange={onChangeWrapper}
        onFocus={onFocus}
      />
      <Button dataTestId={dataTestId} disabled={disabled} placeholder="" size={buttonSize} value={buttonText} />
    </div>
  )
}

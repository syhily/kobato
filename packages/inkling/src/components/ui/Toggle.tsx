import type { ChangeEvent } from 'react'
export interface ToggleProps {
  isChecked?: boolean
  onChange?: (checked: boolean) => void
  dataTestId?: string
  id?: string
  label?: string
}

export function Toggle({ isChecked = false, onChange, dataTestId, id, label }: ToggleProps) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    onChange?.(event.target.checked)
  }

  return (
    <label className="relative inline-flex cursor-pointer items-center" data-testid={dataTestId} htmlFor={id}>
      <input
        aria-label={label}
        checked={isChecked}
        className="size-0 opacity-0"
        id={id}
        type="checkbox"
        onChange={handleChange}
      />
      {label && <span className="sr-only">{label}</span>}
      <span
        className={`block h-6 w-10 rounded-full transition-colors ${isChecked ? 'bg-green' : 'bg-grey-300 dark:bg-grey-700'}`}
      >
        <span
          className={`block size-4 translate-y-1 rounded-full bg-white transition-transform ${isChecked ? 'translate-x-5' : 'translate-x-1'}`}
        />
      </span>
    </label>
  )
}

import { Field, FieldContent, FieldDescription, FieldError } from '@kobato/sdk/document/ui/field'
import { Label } from '@kobato/sdk/document/ui/label'
import { type ReactNode, useId } from 'react'

import { SettingsHintTooltip } from '@/ui/settings/SettingsHintTooltip'

export interface SettingsControlProps {
  'aria-invalid'?: true
  'aria-describedby'?: string
}

type SettingsRowChildren = ReactNode | ((controlProps: SettingsControlProps) => ReactNode)

interface SettingsRowProps {
  label: string
  htmlFor?: string
  labelTooltip?: string
  hint?: ReactNode
  error?: string
  children: SettingsRowChildren
}

export function SettingsRow({ label, htmlFor, labelTooltip, hint, error, children }: SettingsRowProps) {
  const generatedId = useId()
  const descriptionId = hint ? `${generatedId}-description` : undefined
  const errorId = error ? `${generatedId}-error` : undefined
  const describedBy = [descriptionId, errorId].filter(Boolean).join(' ') || undefined
  const controlProps: SettingsControlProps = {
    ...(error ? { 'aria-invalid': true } : {}),
    ...(describedBy ? { 'aria-describedby': describedBy } : {}),
  }
  const renderedChildren = typeof children === 'function' ? children(controlProps) : children

  return (
    <Field data-invalid={error ? true : undefined} orientation="settings-row">
      <div className="flex items-center gap-1.5 sm:pt-2">
        <Label htmlFor={htmlFor}>{label}</Label>
        {labelTooltip ? <SettingsHintTooltip content={labelTooltip} /> : null}
      </div>
      <FieldContent>
        {renderedChildren}
        {hint ? <FieldDescription id={descriptionId}>{hint}</FieldDescription> : null}
        {error ? <FieldError id={errorId}>{error}</FieldError> : null}
      </FieldContent>
    </Field>
  )
}

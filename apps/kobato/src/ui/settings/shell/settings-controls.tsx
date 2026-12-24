import type { ComponentProps, FocusEventHandler } from 'react'

import { getLogger } from '@kobato/sdk/document/logger'
import { Checkbox } from '@kobato/sdk/document/ui/checkbox'
import { Combobox } from '@kobato/sdk/document/ui/combobox'
import { Input } from '@kobato/sdk/document/ui/input'
import { Select } from '@kobato/sdk/document/ui/select'
import { Switch } from '@kobato/sdk/document/ui/switch'
import { Textarea } from '@kobato/sdk/document/ui/textarea'

import { isSettingsSkipCommit } from '@/ui/settings/shell/settings-change-verdict'

const log = getLogger('settings.controls')

async function runFieldCommit(
  scope: string,
  name: string,
  changeHandler: (() => unknown) | undefined,
  save: (field?: string) => unknown,
): Promise<void> {
  try {
    const verdict = await changeHandler?.()
    if (isSettingsSkipCommit(verdict)) {
      return
    }
    await save(name)
  } catch (error) {
    log.warn('settings field commit failed', { scope, name, error })
  }
}

type InputProps = ComponentProps<typeof Input>

interface SettingsInputProps extends Omit<InputProps, 'onBlur'> {
  flushOnBlur: () => void
  onBlur?: FocusEventHandler<HTMLInputElement>
}

export function SettingsInput({ flushOnBlur, onBlur, ...props }: SettingsInputProps) {
  const handleBlur: FocusEventHandler<HTMLInputElement> = (event) => {
    onBlur?.(event)
    flushOnBlur()
  }
  return <Input {...props} onBlur={handleBlur} />
}

type TextareaProps = ComponentProps<typeof Textarea>

interface SettingsTextareaProps extends Omit<TextareaProps, 'onBlur'> {
  flushOnBlur: () => void
  onBlur?: FocusEventHandler<HTMLTextAreaElement>
}

export function SettingsTextarea({ flushOnBlur, onBlur, ...props }: SettingsTextareaProps) {
  const handleBlur: FocusEventHandler<HTMLTextAreaElement> = (event) => {
    onBlur?.(event)
    flushOnBlur()
  }
  return <Textarea {...props} onBlur={handleBlur} />
}

type SwitchProps = ComponentProps<typeof Switch>

interface SettingsSwitchProps extends Omit<SwitchProps, 'onCheckedChange' | 'name'> {
  save: (field?: string) => unknown
  name: string
  onCheckedChange?: SwitchProps['onCheckedChange']
}

export function SettingsSwitch({ save, name, onCheckedChange, ...props }: SettingsSwitchProps) {
  return (
    <Switch
      {...props}
      name={name}
      onCheckedChange={(checked, eventDetails) => {
        onCheckedChange?.(checked, eventDetails)
        void save(name)
      }}
    />
  )
}

type CheckboxProps = ComponentProps<typeof Checkbox>

interface SettingsCheckboxProps extends Omit<CheckboxProps, 'onCheckedChange' | 'name'> {
  save: (field?: string) => unknown
  name: string
  onCheckedChange?: CheckboxProps['onCheckedChange']
}

export function SettingsCheckbox({ save, name, onCheckedChange, ...props }: SettingsCheckboxProps) {
  return (
    <Checkbox
      {...props}
      name={name}
      onCheckedChange={(checked, eventDetails) => {
        onCheckedChange?.(checked, eventDetails)
        void save(name)
      }}
    />
  )
}

type SelectProps<Value> = ComponentProps<typeof Select<Value>>

interface SettingsSelectProps<Value> extends Omit<SelectProps<Value>, 'onValueChange' | 'name'> {
  save: (field?: string) => unknown
  name: string
  onValueChange?: (value: Value | null, eventDetails: unknown) => unknown
}

export function SettingsSelect<Value>({ save, name, onValueChange, ...props }: SettingsSelectProps<Value>) {
  return (
    <Select<Value>
      {...props}
      name={name}
      onValueChange={(value, eventDetails) => {
        void runFieldCommit('select', name, () => onValueChange?.(value, eventDetails), save)
      }}
    />
  )
}

type ComboboxProps<Value> = ComponentProps<typeof Combobox<Value>>

interface SettingsComboboxProps<Value> extends Omit<ComboboxProps<Value>, 'onValueChange' | 'name'> {
  save: (field?: string) => unknown
  name: string
  onValueChange?: (value: Value | null, eventDetails: unknown) => unknown
}

export function SettingsCombobox<Value>({ save, name, onValueChange, ...props }: SettingsComboboxProps<Value>) {
  return (
    <Combobox<Value>
      {...props}
      name={name}
      onValueChange={(value, eventDetails) => {
        void runFieldCommit('combobox', name, () => onValueChange?.(value, eventDetails), save)
      }}
    />
  )
}

import type { ComponentProps } from 'react'

import { Checkbox } from '@/ui/design/components/checkbox'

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

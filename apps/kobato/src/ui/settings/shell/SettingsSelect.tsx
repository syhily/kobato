import type { ComponentProps } from 'react'

import { getLogger } from '@kobato/sdk/document/logger'

import { Select } from '@/ui/design/components/select'
import { isSettingsSkipCommit } from '@/ui/settings/shell/settings-change-verdict'

const log = getLogger('settings.select')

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
        void (async () => {
          try {
            const verdict = await onValueChange?.(value, eventDetails)
            if (isSettingsSkipCommit(verdict)) {
              return
            }
            await save(name)
          } catch (error) {
            log.warn('settings select change failed', { name, error })
          }
        })()
      }}
    />
  )
}

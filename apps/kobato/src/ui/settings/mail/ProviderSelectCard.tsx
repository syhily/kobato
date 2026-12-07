import type { MailLoaderShape } from '@kobato/api/floor/settings/sections/mail'

import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { useCallback } from 'react'
import { Controller } from 'react-hook-form'

import { SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/design/components/select'
import { SettingsRow } from '@/ui/settings/SettingsSection'
import { SettingGroup } from '@/ui/settings/shell/SettingGroup'
import { SettingGroupContent } from '@/ui/settings/shell/SettingGroupContent'
import { SettingsSelect } from '@/ui/settings/shell/SettingsSelect'
import { useSettingsCard } from '@/ui/settings/shell/use-settings-card'

const TRANSPORT_OPTIONS: { value: MailLoaderShape['mail']['transport']; label: string }[] = [
  { value: 'smtp', label: 'SMTP' },
  { value: 'mailgun', label: 'Mailgun' },
]

export function ProviderSelectCard({
  mail,
  onTransportSaved,
}: {
  mail: MailLoaderShape
  onTransportSaved: (transport: MailLoaderShape['mail']['transport']) => void
}) {
  const { t } = useI18n()
  const { form, settingGroupProps, save } = useSettingsCard<
    MailLoaderShape,
    { transport: MailLoaderShape['mail']['transport'] }
  >({
    section: 'mail',
    source: mail,
    toState: (source) => ({ transport: source.mail.transport }),
    fromState: (state) => ({
      mail: { transport: state.transport },
    }),
    onSaved: useCallback((section: MailLoaderShape) => onTransportSaved(section.mail.transport), [onTransportSaved]),
  })

  return (
    <SettingGroup
      title={t('admin.settings.mail.provider.title')}
      description={t('admin.settings.mail.provider.description')}
      {...settingGroupProps}
    >
      <SettingGroupContent>
        <SettingsRow
          label={t('admin.settings.mail.provider.label')}
          htmlFor="mail-transport"
          hint={t('admin.settings.mail.provider.hint')}
        >
          <Controller
            control={form.control}
            name="transport"
            render={({ field }) => (
              <SettingsSelect
                name={field.name}
                value={field.value}
                save={save}
                onValueChange={(value) => {
                  if (value === 'smtp' || value === 'mailgun') {
                    field.onChange(value)
                  }
                }}
              >
                <div className="w-full sm:w-56">
                  <SelectTrigger id="mail-transport" full>
                    <SelectValue placeholder={t('admin.settings.mail.provider.placeholder')}>
                      {(value: MailLoaderShape['mail']['transport'] | null) =>
                        TRANSPORT_OPTIONS.find((option) => option.value === value)?.label ?? value ?? ''
                      }
                    </SelectValue>
                  </SelectTrigger>
                </div>
                <SelectContent>
                  {TRANSPORT_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </SettingsSelect>
            )}
          />
        </SettingsRow>
      </SettingGroupContent>
    </SettingGroup>
  )
}

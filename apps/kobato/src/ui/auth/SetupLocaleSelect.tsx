import { LOCALE_DISPLAY_NAMES, SUPPORTED_LOCALES, type AppLocale } from '@kobato/api/floor/i18n/locales'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Label } from '@kobato/sdk/document/ui/label'
import { Select, SelectContent, SelectItem, SelectValue } from '@kobato/sdk/document/ui/select'

import { AuthSelectTrigger } from '@/ui/design/components/AuthSelectTrigger'

const LOCALE_ITEMS = SUPPORTED_LOCALES.map((locale) => ({ value: locale, label: LOCALE_DISPLAY_NAMES[locale] }))

interface SetupLocaleSelectProps {
  value: AppLocale
  onValueChange: (locale: AppLocale) => void
  disabled?: boolean
}

export function SetupLocaleSelect({ value, onValueChange, disabled = false }: SetupLocaleSelectProps) {
  const { t } = useI18n()

  return (
    <div className="flex w-full flex-col gap-2">
      <Label className="text-md font-semibold" htmlFor="setup-locale">
        {t('auth.setup.locale')}
      </Label>
      <Select<AppLocale>
        items={LOCALE_ITEMS}
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next !== null) {
            onValueChange(next)
          }
        }}
      >
        <AuthSelectTrigger id="setup-locale" aria-describedby="setup-locale-hint">
          <SelectValue>
            {(current: AppLocale | null) => (current === null ? '' : LOCALE_DISPLAY_NAMES[current])}
          </SelectValue>
        </AuthSelectTrigger>
        <SelectContent>
          {SUPPORTED_LOCALES.map((locale) => (
            <SelectItem key={locale} value={locale}>
              {LOCALE_DISPLAY_NAMES[locale]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p id="setup-locale-hint" className="text-sm text-muted-foreground">
        {t('auth.setup.localeHint')}
      </p>
    </div>
  )
}

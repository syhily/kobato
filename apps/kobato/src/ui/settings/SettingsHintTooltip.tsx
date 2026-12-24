import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Tooltip } from '@kobato/sdk/document/ui/tooltip'
import { CircleHelpIcon } from 'lucide-react'

export function SettingsHintTooltip({ content }: { content: string }) {
  const { t } = useI18n()
  return (
    <Tooltip>
      <Tooltip.Trigger aria-label={t('admin.settings.shared.hintTooltip')} variant="icon">
        <CircleHelpIcon className="size-3.5" />
      </Tooltip.Trigger>
      <Tooltip.Content>{content}</Tooltip.Content>
    </Tooltip>
  )
}

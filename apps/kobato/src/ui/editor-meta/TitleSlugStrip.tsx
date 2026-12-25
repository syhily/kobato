import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { useI18n } from '@kobato/sdk/document/I18nProvider'

interface TitleSlugStripProps {
  entityLabelId: UiMessageId
  title: string
  slug: string
  onTitleChange: (value: string) => void
  onSlugChange: (value: string) => void
  disabled?: boolean
}

export function TitleSlugStrip({
  entityLabelId,
  title,
  slug,
  onTitleChange,
  onSlugChange,
  disabled,
}: TitleSlugStripProps) {
  const { t } = useI18n()
  return (
    <div className="flex flex-col gap-1">
      <input
        type="text"
        className="w-full bg-transparent text-2xl leading-tight font-bold tracking-tight text-foreground outline-none placeholder:text-muted-foreground md:text-3xl"
        aria-label={t('admin.editor.titleField', { entity: t(entityLabelId) })}
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
        placeholder={t('admin.editor.titleField', { entity: t(entityLabelId) })}
        maxLength={200}
        disabled={disabled}
      />
      <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
        <span>/</span>
        <div className="grow">
          <input
            type="text"
            className="w-full bg-transparent outline-none placeholder:text-muted-foreground"
            aria-label={t('admin.editor.slugAria')}
            value={slug}
            onChange={(e) => onSlugChange(e.target.value)}
            placeholder={t('admin.editor.slugPlaceholder')}
            maxLength={80}
            disabled={disabled}
          />
        </div>
      </div>
    </div>
  )
}

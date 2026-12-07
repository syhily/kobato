import type { ContentSettings } from '@kobato/api/floor/settings/types'

import { DEFAULT_FOOTNOTES_SECTION_TITLE } from '@kobato/api/floor/settings/presentation'
import { useI18n } from '@kobato/sdk/document/I18nProvider'

import { SettingsRow } from '@/ui/settings/SettingsSection'
import { SettingGroup } from '@/ui/settings/shell/SettingGroup'
import { SettingGroupContent } from '@/ui/settings/shell/SettingGroupContent'
import { SettingsInput } from '@/ui/settings/shell/SettingsInput'
import { useSettingsCard } from '@/ui/settings/shell/use-settings-card'

export function ContentFootnotesCard({ content }: { content: ContentSettings }) {
  const { t } = useI18n()
  const { form, flushOnBlur, settingGroupProps } = useSettingsCard<ContentSettings, { footnotesSectionTitle: string }>({
    section: 'content',
    source: content,
    toState: (source) => ({
      footnotesSectionTitle: source.footnotes?.sectionTitle ?? DEFAULT_FOOTNOTES_SECTION_TITLE,
    }),
    fromState: (state) => ({
      footnotes: { sectionTitle: state.footnotesSectionTitle.trim() || DEFAULT_FOOTNOTES_SECTION_TITLE },
    }),
  })

  return (
    <SettingGroup
      title={t('admin.settings.content.footnotes.title')}
      description={t('admin.settings.content.footnotes.description')}
      {...settingGroupProps}
    >
      <SettingGroupContent>
        <SettingsRow label={t('admin.settings.content.footnotes.label')} htmlFor="content-footnotes-section-title">
          <SettingsInput
            flushOnBlur={flushOnBlur}
            id="content-footnotes-section-title"
            type="text"
            maxLength={120}
            {...form.register('footnotesSectionTitle')}
          />
        </SettingsRow>
      </SettingGroupContent>
    </SettingGroup>
  )
}

import type { ContentSettings } from '@kobato/api/floor/settings/types'

import { useI18n } from '@kobato/sdk/document/I18nProvider'

import { SettingsRow } from '@/ui/settings/SettingsSection'
import { SettingGroup } from '@/ui/settings/shell/SettingGroup'
import { SettingGroupContent } from '@/ui/settings/shell/SettingGroupContent'
import { SettingsInput } from '@/ui/settings/shell/settings-controls'
import { useSettingsCard } from '@/ui/settings/shell/use-settings-card'

export function ContentPaginationCard({ content }: { content: ContentSettings }) {
  const { t } = useI18n()
  const { form, flushOnBlur, settingGroupProps } = useSettingsCard({
    section: 'content',
    source: content,
    path: 'pagination',
  })

  return (
    <SettingGroup
      title={t('admin.settings.content.pagination.title')}
      description={t('admin.settings.content.pagination.description')}
      {...settingGroupProps}
    >
      <SettingGroupContent>
        <SettingsRow label={t('admin.settings.content.pagination.posts')} htmlFor="content-pag-posts">
          <SettingsInput
            flushOnBlur={flushOnBlur}
            id="content-pag-posts"
            type="number"
            min={1}
            max={100}
            {...form.register('posts', { valueAsNumber: true })}
          />
        </SettingsRow>
        <SettingsRow label={t('admin.settings.content.pagination.category')} htmlFor="content-pag-category">
          <SettingsInput
            flushOnBlur={flushOnBlur}
            id="content-pag-category"
            type="number"
            min={1}
            max={100}
            {...form.register('category', { valueAsNumber: true })}
          />
        </SettingsRow>
        <SettingsRow label={t('admin.settings.content.pagination.tags')} htmlFor="content-pag-tags">
          <SettingsInput
            flushOnBlur={flushOnBlur}
            id="content-pag-tags"
            type="number"
            min={1}
            max={100}
            {...form.register('tags', { valueAsNumber: true })}
          />
        </SettingsRow>
        <SettingsRow label={t('admin.settings.content.pagination.search')} htmlFor="content-pag-search">
          <SettingsInput
            flushOnBlur={flushOnBlur}
            id="content-pag-search"
            type="number"
            min={1}
            max={100}
            {...form.register('search', { valueAsNumber: true })}
          />
        </SettingsRow>
      </SettingGroupContent>
    </SettingGroup>
  )
}

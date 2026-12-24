import type { SidebarSettings, SidebarWidget } from '@kobato/api/floor/settings/types'

import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Controller } from 'react-hook-form'

import { FieldLabel } from '@/ui/design/components/field'
import { SortableDragHandle, useSortableRow } from '@/ui/design/lib/sortable'
import { SettingsRow } from '@/ui/settings/SettingsSection'
import { SettingsInput } from '@/ui/settings/shell/SettingsInput'
import { SettingsSwitch } from '@/ui/settings/shell/SettingsSwitch'
import { useSettingsCard } from '@/ui/settings/shell/use-settings-card'
import { WIDGET_HINT_IDS, WIDGET_LABEL_IDS } from '@/ui/settings/sidebar/model'

export function SortableWidgetRow({
  widget,
  index,
  form,
  save,
  flushOnBlur,
}: {
  widget: SidebarWidget
  index: number
  form: ReturnType<typeof useSettingsCard<SidebarSettings, { widgets: SidebarWidget[] }>>['form']
  save: () => unknown
  flushOnBlur: () => void
}) {
  const { t } = useI18n()
  const { setNodeRef, motion, motionProps, isDragging, dragHandleProps } = useSortableRow({ id: widget.type })
  const style: { [key: `--${string}`]: string | undefined } = {
    '--sortable-transform': motion.transform,
    '--sortable-transition': motion.transition,
  }
  const hasCount = widget.type === 'recentPosts' || widget.type === 'recentComments' || widget.type === 'randomTags'

  return (
    <div
      ref={setNodeRef}
      {...motionProps}
      style={style}
      className={cn('flex items-center gap-3 rounded-xl border bg-muted/30 p-3', isDragging && 'opacity-50')}
    >
      <SortableDragHandle {...dragHandleProps} />
      <div className="flex-1">
        <SettingsRow label={t(WIDGET_LABEL_IDS[widget.type])} hint={t(WIDGET_HINT_IDS[widget.type])}>
          <div className="flex items-center gap-3">
            <Controller
              control={form.control}
              name={`widgets.${index}.enabled` as const}
              render={({ field }) => (
                <SettingsSwitch
                  name={field.name}
                  id={`sidebar-${widget.type}`}
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  save={save}
                />
              )}
            />
            <FieldLabel htmlFor={`sidebar-${widget.type}`}>{t('admin.settings.sidebar.widget.enable')}</FieldLabel>
          </div>
        </SettingsRow>
        {hasCount && (
          <div className="mt-2 pl-0">
            <SettingsRow label={t('admin.settings.sidebar.widget.count')} htmlFor={`sidebar-${widget.type}-count`}>
              <SettingsInput
                flushOnBlur={flushOnBlur}
                id={`sidebar-${widget.type}-count`}
                type="number"
                min={0}
                max={100}
                {...form.register(`widgets.${index}.count`, { valueAsNumber: true })}
              />
            </SettingsRow>
          </div>
        )}
      </div>
    </div>
  )
}

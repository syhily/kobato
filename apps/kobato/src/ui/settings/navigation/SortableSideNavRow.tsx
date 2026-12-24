import type { NavigationSettings } from '@kobato/api/floor/settings/types'

import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { Label } from '@kobato/sdk/document/ui/label'
import { Trash2Icon } from 'lucide-react'
import { Controller } from 'react-hook-form'

import type { SideNavRow } from '@/ui/settings/navigation/row-model'

import { Field, FieldLabel } from '@/ui/design/components/field'
import { SortableDragHandle, useSortableRow } from '@/ui/design/lib/sortable'
import { SettingsCheckbox } from '@/ui/settings/shell/SettingsCheckbox'
import { SettingsInput } from '@/ui/settings/shell/SettingsInput'
import { useSettingsCard } from '@/ui/settings/shell/use-settings-card'

export function SortableSideNavRow({
  field,
  index,
  form,
  flushOnBlur,
  save,
  onRemove,
}: {
  field: SideNavRow
  index: number
  form: ReturnType<typeof useSettingsCard<NavigationSettings, { sideNavRows: SideNavRow[] }>>['form']
  flushOnBlur: () => void
  save: () => unknown
  onRemove: (index: number) => void
}) {
  const { t } = useI18n()
  const { setNodeRef, motion, motionProps, isDragging, dragHandleProps } = useSortableRow({ id: field.clientId })
  const style: { [key: `--${string}`]: string | undefined } = {
    '--sortable-transform': motion.transform,
    '--sortable-transition': motion.transition,
  }

  return (
    <div
      ref={setNodeRef}
      {...motionProps}
      style={style}
      className={cn('flex items-center gap-3 rounded-xl border bg-muted/30 p-3', isDragging && 'opacity-50')}
    >
      <SortableDragHandle {...dragHandleProps} />
      <div className="flex flex-1 flex-col gap-2 sm:flex-row">
        <div className="flex flex-col gap-1 sm:flex-1">
          <Label htmlFor={`nav-text-${index}`}>{t('admin.settings.navigation.side.text')}</Label>
          <SettingsInput
            flushOnBlur={flushOnBlur}
            id={`nav-text-${index}`}
            maxLength={40}
            {...form.register(`sideNavRows.${index}.text`)}
          />
        </div>
        <div className="flex flex-col gap-1 sm:flex-1">
          <Label htmlFor={`nav-link-${index}`}>{t('admin.settings.navigation.side.link')}</Label>
          <SettingsInput
            flushOnBlur={flushOnBlur}
            id={`nav-link-${index}`}
            maxLength={200}
            placeholder={t('admin.settings.navigation.side.linkPlaceholder')}
            {...form.register(`sideNavRows.${index}.link`)}
          />
        </div>
        <div className="flex items-center gap-3">
          <div className="w-fit">
            <Field orientation="horizontal">
              <Controller
                control={form.control}
                name={`sideNavRows.${index}.newTab` as const}
                render={({ field }) => (
                  <SettingsCheckbox
                    name={field.name}
                    id={`nav-newtab-${index}`}
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    save={save}
                  />
                )}
              />
              <FieldLabel htmlFor={`nav-newtab-${index}`}>{t('admin.settings.navigation.side.newTab')}</FieldLabel>
            </Field>
          </div>
          <Button
            type="button"
            variant="destructive-soft"
            size="icon"
            onClick={() => onRemove(index)}
            aria-label={t('common.action.delete')}
          >
            <Trash2Icon data-icon />
          </Button>
        </div>
      </div>
    </div>
  )
}

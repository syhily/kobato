import type { AvatarSource } from '@kobato/api/floor/assets/avatar'

import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'

import { SortableDragHandle, useSortableRow } from '@/ui/design/lib/sortable'
import { AVATAR_SOURCE_LABEL_IDS } from '@/ui/settings/comments/model'

export function SortableSourceRow({ source }: { source: AvatarSource }) {
  const { t } = useI18n()
  const { setNodeRef, motion, isDragging, dragHandleProps } = useSortableRow({ id: source })
  const style: { [key: `--${string}`]: string | undefined } = {
    '--sortable-transform': motion.transform,
    '--sortable-transition': motion.transition,
  }
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'sortable-motion',
        'flex items-center gap-3 rounded-xl border bg-muted/30 p-3',
        isDragging && 'opacity-50',
      )}
    >
      <SortableDragHandle {...dragHandleProps} />
      <span className="flex-1 text-sm">{t(AVATAR_SOURCE_LABEL_IDS[source])}</span>
    </div>
  )
}

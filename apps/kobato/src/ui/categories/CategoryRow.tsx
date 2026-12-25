import type { AdminCategoryDto } from '@kobato/api/contracts/admin/categories'

import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Image } from '@kobato/sdk/document/ui/image'
import { Skeleton } from '@kobato/sdk/document/ui/skeleton'
import { TooltipText } from '@kobato/sdk/document/ui/tooltip-text'
import { ExternalLinkIcon, GripVerticalIcon, SquarePenIcon, Trash2Icon } from 'lucide-react'
import { Fragment, memo } from 'react'
import { Link } from 'react-router'

import { rowActionButtonClass, rowActionDangerButtonClass } from '@/ui/design/components/list/row-action-class'
import { useSortableRow } from '@/ui/design/lib/sortable'

interface CategoryRowProps {
  category: AdminCategoryDto
  sortEnabled: boolean
  onEdit: () => void
  onDelete: () => void
}

export const CategoryRow = memo(function CategoryRow({ category, sortEnabled, onEdit, onDelete }: CategoryRowProps) {
  const { t } = useI18n()
  const { setNodeRef, motion, isDragging, dragHandleProps } = useSortableRow({
    id: category.id,
    disabled: !sortEnabled,
  })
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
        'group relative flex items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/50',
        isDragging && 'opacity-50',
      )}
    >
      <button
        type="button"
        {...dragHandleProps.attributes}
        {...dragHandleProps.listeners}
        className={
          sortEnabled
            ? 'flex size-6 shrink-0 cursor-grab items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground active:cursor-grabbing'
            : 'flex size-6 shrink-0 cursor-not-allowed items-center justify-center rounded-sm text-muted-foreground/40'
        }
        aria-label={t('admin.shared.filter.dragSort')}
      >
        <GripVerticalIcon className="size-4" />
      </button>

      <div className="relative aspect-16/10 w-25 shrink-0 overflow-hidden rounded-xl bg-muted">
        {category.cover ? (
          <Image src={category.cover} alt={category.name} width={200} height={125} fill fit="cover" loading="lazy" />
        ) : null}
      </div>

      <div className="min-w-0 flex-1">
        <button type="button" onClick={onEdit} className="truncate text-md font-semibold hover:underline">
          {category.name}
        </button>
        <p className="mt-0.5 flex items-center gap-1 truncate text-caption text-muted-foreground">
          <a
            href={`/cats/${category.slug}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:text-foreground"
          >
            <ExternalLinkIcon className="size-3" />
            <span className="font-mono">/cats/{category.slug}</span>
          </a>
          {category.description ? (
            <>
              <span>·</span>
              <TooltipText text={category.description} />
            </>
          ) : null}
        </p>
      </div>

      <Link
        to={`/admin/posts?category=${encodeURIComponent(category.id)}`}
        className="hidden w-13 shrink-0 justify-end text-caption text-muted-foreground tabular-nums hover:text-foreground md:flex"
      >
        {t('admin.categories.postCount', { count: category.postCount })}
      </Link>

      <button type="button" onClick={onEdit} className={rowActionButtonClass} title={t('common.action.edit')}>
        <SquarePenIcon className="size-4" />
      </button>

      <button type="button" onClick={onDelete} className={rowActionDangerButtonClass} title={t('common.action.delete')}>
        <Trash2Icon className="size-4" />
      </button>
    </div>
  )
})

export function CategoriesSkeleton() {
  return (
    <div className="divide-y">
      {Array.from({ length: 4 }, (_, i) => (
        <Fragment key={`skeleton-${i}`}>
          <div className="flex items-center gap-4 px-4 py-3">
            <div className="size-6 shrink-0">
              <Skeleton className="size-full rounded-sm" />
            </div>
            <div className="aspect-16/10 w-25 shrink-0">
              <Skeleton className="size-full rounded-xl" />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="h-4 w-1/3">
                <Skeleton className="size-full" />
              </div>
              <div className="h-3 w-1/4">
                <Skeleton className="size-full" />
              </div>
            </div>
            <div className="hidden h-4 w-13 md:block">
              <Skeleton className="size-full" />
            </div>
            <div className="h-8.5 w-13">
              <Skeleton className="size-full rounded-xl" />
            </div>
            <div className="h-8.5 w-13">
              <Skeleton className="size-full rounded-xl" />
            </div>
          </div>
        </Fragment>
      ))}
    </div>
  )
}

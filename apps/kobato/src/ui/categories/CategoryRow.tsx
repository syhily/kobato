import type { AdminCategoryDto } from '@kobato/api/contracts/admin/categories'

import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Image } from '@kobato/sdk/document/ui/image'
import { Skeleton } from '@kobato/sdk/document/ui/skeleton'
import { Tooltip } from '@kobato/sdk/document/ui/tooltip'
import { ExternalLinkIcon, GripVerticalIcon, SquarePenIcon, Trash2Icon } from 'lucide-react'
import { Fragment, memo } from 'react'
import { Link } from 'react-router'

import { useSortableRow } from '@/ui/design/lib/sortable'

interface CategoryRowProps {
  category: AdminCategoryDto
  sortEnabled: boolean
  onEdit: () => void
  onDelete: () => void
}

export const CategoryRow = memo(function CategoryRow({ category, sortEnabled, onEdit, onDelete }: CategoryRowProps) {
  const { t } = useI18n()
  const { setNodeRef, motion, motionProps, isDragging, dragHandleProps } = useSortableRow({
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
      {...motionProps}
      style={style}
      className={cn(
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

      <div className="relative aspect-16/10 w-admin-thumb shrink-0 overflow-hidden rounded-xl bg-muted">
        {category.cover ? (
          <Image src={category.cover} alt={category.name} width={200} height={125} fill fit="cover" loading="lazy" />
        ) : null}
      </div>

      <div className="min-w-0 flex-1">
        <button type="button" onClick={onEdit} className="truncate text-admin-base font-semibold hover:underline">
          {category.name}
        </button>
        <p className="mt-0.5 flex items-center gap-1 truncate text-admin-sm text-muted-foreground">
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
              <CategoryDescription description={category.description} />
            </>
          ) : null}
        </p>
      </div>

      <Link
        to={`/admin/posts?category=${encodeURIComponent(category.id)}`}
        className="hidden w-admin-col-narrow shrink-0 justify-end text-admin-sm text-muted-foreground tabular-nums hover:text-foreground md:flex"
      >
        {t('admin.categories.postCount', { count: category.postCount })}
      </Link>

      <button
        type="button"
        onClick={onEdit}
        className="inline-flex h-sidebar-item w-admin-col-narrow shrink-0 items-center justify-center rounded-xl border border-line-muted text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
        title={t('common.action.edit')}
      >
        <SquarePenIcon className="size-4" />
      </button>

      <button
        type="button"
        onClick={onDelete}
        className="inline-flex h-sidebar-item w-admin-col-narrow shrink-0 items-center justify-center rounded-xl border border-line-muted text-muted-foreground transition-colors hover:border-destructive/30 hover:text-destructive"
        title={t('common.action.delete')}
      >
        <Trash2Icon className="size-4" />
      </button>
    </div>
  )
})

interface CategoryDescriptionProps {
  description: string
}

function CategoryDescription({ description }: CategoryDescriptionProps) {
  return (
    <Tooltip placement="top">
      <Tooltip.Trigger as="button" type="button" variant="hint">
        {description}
      </Tooltip.Trigger>
      <Tooltip.Content>{description}</Tooltip.Content>
    </Tooltip>
  )
}

export function CategoriesSkeleton() {
  return (
    <div className="divide-y">
      {Array.from({ length: 4 }, (_, i) => (
        <Fragment key={`skeleton-${i}`}>
          <div className="flex items-center gap-4 px-4 py-3">
            <div className="size-6 shrink-0">
              <Skeleton radius="sm" fill />
            </div>
            <div className="aspect-16/10 w-admin-thumb shrink-0">
              <Skeleton radius="xl" fill />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="h-4 w-1/3">
                <Skeleton fill />
              </div>
              <div className="h-3 w-1/4">
                <Skeleton fill />
              </div>
            </div>
            <div className="hidden h-4 w-admin-col-narrow md:block">
              <Skeleton fill />
            </div>
            <div className="h-sidebar-item w-admin-col-narrow">
              <Skeleton radius="xl" fill />
            </div>
            <div className="h-sidebar-item w-admin-col-narrow">
              <Skeleton radius="xl" fill />
            </div>
          </div>
        </Fragment>
      ))}
    </div>
  )
}

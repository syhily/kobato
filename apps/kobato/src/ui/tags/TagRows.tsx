import type { AdminTagDto } from '@kobato/api/contracts/admin/tags'

import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Skeleton } from '@kobato/sdk/document/ui/skeleton'
import { TableCell, TableRow } from '@kobato/sdk/document/ui/table'
import { SquarePenIcon, Trash2Icon } from 'lucide-react'
import { memo } from 'react'
import { Link } from 'react-router'

import { rowActionButtonClass, rowActionDangerButtonClass } from '@/ui/design/components/list/row-action-class'
import { skeletonKeys } from '@/ui/design/lib/skeleton-keys'

interface TagRowProps {
  tag: AdminTagDto
  disabled: boolean
  onEdit: () => void
  onDelete: () => void
}

export const TagRow = memo(function TagRow({ tag, disabled, onEdit, onDelete }: TagRowProps) {
  const { t } = useI18n()
  return (
    <TableRow>
      <TableCell className="py-5">
        <span>{tag.name}</span>
      </TableCell>
      <TableCell className="py-5">
        <span className="text-sm text-muted-foreground">{tag.slug}</span>
      </TableCell>
      <TableCell className="py-5">
        <Link
          to={`/admin/posts?tag=${encodeURIComponent(tag.name)}`}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          {t('admin.categories.postCount', { count: tag.postCount })}
        </Link>
      </TableCell>
      <TableCell className="py-5 pr-4 text-right">
        <div className="flex justify-end gap-1">
          <button
            type="button"
            className={rowActionButtonClass}
            onClick={onEdit}
            disabled={disabled}
            title={t('common.action.edit')}
            aria-label={t('admin.tags.row.edit', { name: tag.name })}
          >
            <SquarePenIcon className="size-4" />
          </button>
          <button
            type="button"
            className={rowActionDangerButtonClass}
            onClick={onDelete}
            disabled={disabled}
            title={t('common.action.delete')}
            aria-label={t('admin.tags.row.delete', { name: tag.name })}
          >
            <Trash2Icon className="size-4" />
          </button>
        </div>
      </TableCell>
    </TableRow>
  )
})

export function TagsSkeleton() {
  return (
    <>
      {skeletonKeys(6).map((key) => (
        <TableRow key={key}>
          <TableCell className="py-5" colSpan={3}>
            <div className="h-4 w-1/3">
              <Skeleton className="size-full" />
            </div>
          </TableCell>
        </TableRow>
      ))}
    </>
  )
}

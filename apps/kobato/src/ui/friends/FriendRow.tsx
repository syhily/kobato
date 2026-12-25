import type { AdminFriendDto } from '@kobato/api/contracts/admin/friends'

import { safeHref } from '@kobato/api/floor/utils/safe-url'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Badge } from '@kobato/sdk/document/ui/badge'
import { Skeleton } from '@kobato/sdk/document/ui/skeleton'
import { TooltipText } from '@kobato/sdk/document/ui/tooltip-text'
import { ExternalLinkIcon, EyeIcon, EyeOffIcon, SquarePenIcon, Trash2Icon } from 'lucide-react'
import { memo } from 'react'

import { rowActionButtonClass, rowActionDangerButtonClass } from '@/ui/design/components/list/row-action-class'

interface FriendRowProps {
  friend: AdminFriendDto
  disabled: boolean
  onEdit: () => void
  onDelete: () => void
}

export const FriendRow = memo(function FriendRow({ friend, disabled, onEdit, onDelete }: FriendRowProps) {
  const { t } = useI18n()
  const homepageHref = safeHref(friend.homepage)

  return (
    <div className="group relative flex items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/50">
      <div className="relative aspect-3/1 w-40 shrink-0 overflow-hidden rounded-xl bg-muted">
        <img
          src={friend.poster}
          alt={friend.website}
          loading="lazy"
          decoding="async"
          className="size-full object-contain"
        />
      </div>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onEdit}
          disabled={disabled}
          aria-label={t('admin.friends.row.edit', { website: friend.website })}
          className="truncate text-md font-semibold hover:underline disabled:cursor-not-allowed disabled:opacity-50"
        >
          {friend.website}
        </button>
        <p className="mt-0.5 flex items-center gap-2 truncate text-caption text-muted-foreground">
          {homepageHref ? (
            <a
              href={homepageHref}
              target="_blank"
              rel="nofollow noreferrer"
              className="inline-flex items-center gap-1 hover:text-foreground"
            >
              <ExternalLinkIcon className="size-3" />
              <span className="max-w-xs truncate font-mono">{friend.homepage}</span>
            </a>
          ) : (
            <span className="max-w-xs truncate font-mono">{friend.homepage}</span>
          )}
          {friend.description ? (
            <>
              <span>·</span>
              <TooltipText text={friend.description} />
            </>
          ) : null}
        </p>
      </div>

      <div className="hidden w-13 shrink-0 justify-end md:flex">
        {friend.visible ? (
          <Badge variant="secondary">
            <EyeIcon className="size-3" /> {t('admin.friends.row.visible')}
          </Badge>
        ) : (
          <Badge variant="quiet">
            <EyeOffIcon className="size-3" /> {t('admin.friends.row.hidden')}
          </Badge>
        )}
      </div>

      <button
        type="button"
        className={rowActionButtonClass}
        onClick={onEdit}
        disabled={disabled}
        title={t('common.action.edit')}
      >
        <SquarePenIcon className="size-4" />
      </button>

      <button
        type="button"
        className={rowActionDangerButtonClass}
        onClick={onDelete}
        disabled={disabled}
        title={t('common.action.delete')}
        aria-label={t('admin.friends.row.delete', { website: friend.website })}
      >
        <Trash2Icon className="size-4" />
      </button>
    </div>
  )
})

export function FriendsSkeleton() {
  return (
    <div className="divide-y">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={`skeleton-${i}`} className="flex items-center gap-4 px-4 py-3">
          <div className="aspect-3/1 w-40 shrink-0">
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
          <div className="hidden h-8.5 w-13 md:block">
            <Skeleton className="size-full" />
          </div>
          <div className="h-8.5 w-13">
            <Skeleton className="size-full rounded-xl" />
          </div>
          <div className="h-8.5 w-13">
            <Skeleton className="size-full rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  )
}

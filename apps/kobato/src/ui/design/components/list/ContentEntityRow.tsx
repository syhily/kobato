import type { AdminMetaBaseDto } from '@kobato/api/contracts/admin/content-admin-base'
import type { ReactNode } from 'react'

import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Image } from '@kobato/sdk/document/ui/image'
import { ImageIcon, MessageSquareIcon, SquarePenIcon } from 'lucide-react'
import { Link } from 'react-router'

import { ContentEntityRowStatusPill } from '@/ui/design/components/list/ContentEntityRowStatusPill'

export type ContentEntityRowFacts = Pick<
  AdminMetaBaseDto,
  'title' | 'cover' | 'deletedAt' | 'published' | 'publishedRevisionId' | 'commentPublicId' | 'commentCount'
>

interface ContentEntityRowProps {
  row: ContentEntityRowFacts
  editTo: string
  subtitle: ReactNode
  titleAdornment?: ReactNode
  publishedStatus?: ReactNode
}

function ContentEntityRowStatus({ row, publishedStatus }: { row: ContentEntityRowFacts; publishedStatus?: ReactNode }) {
  const { t } = useI18n()
  if (row.deletedAt !== null) {
    return (
      <ContentEntityRowStatusPill tone="destructive">{t('admin.content.status.deleted')}</ContentEntityRowStatusPill>
    )
  }
  if (!row.published) {
    return <ContentEntityRowStatusPill tone="draft">{t('admin.content.status.draft')}</ContentEntityRowStatusPill>
  }
  if (row.publishedRevisionId === null) {
    return <ContentEntityRowStatusPill tone="warn">{t('admin.content.status.draftOnly')}</ContentEntityRowStatusPill>
  }
  if (publishedStatus !== undefined) {
    return publishedStatus
  }
  return <span className="text-admin-sm text-muted-foreground">{t('admin.content.status.published')}</span>
}

export function ContentEntityRow({ row, editTo, subtitle, titleAdornment, publishedStatus }: ContentEntityRowProps) {
  const { t } = useI18n()
  const isDeleted = row.deletedAt !== null

  return (
    <div
      className={cn(
        'group flex items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/50',
        isDeleted && 'opacity-60',
      )}
      data-deleted={isDeleted || undefined}
    >
      <div className="relative aspect-16/10 w-admin-thumb shrink-0 overflow-hidden rounded-xl bg-muted">
        {row.cover ? (
          <Image src={row.cover} alt="" width={200} height={125} fill fit="cover" loading="lazy" />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <ImageIcon className="size-5" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <Link to={editTo} className="truncate text-admin-base font-semibold hover:underline">
            {row.title}
          </Link>
          {titleAdornment}
        </div>

        <p className="mt-0.5 truncate text-admin-sm text-muted-foreground">{subtitle}</p>

        <div className="mt-1">
          <ContentEntityRowStatus row={row} publishedStatus={publishedStatus} />
        </div>
      </div>

      <Link
        to={`/admin/comments?pageKey=${encodeURIComponent(row.commentPublicId)}`}
        className="hidden w-admin-col-narrow shrink-0 items-center gap-1 text-admin-sm text-muted-foreground transition-colors hover:text-foreground md:flex"
      >
        <MessageSquareIcon className="size-4" />
        <span className="tabular-nums">{row.commentCount}</span>
      </Link>

      <Link
        to={editTo}
        className="inline-flex h-sidebar-item w-admin-col-narrow shrink-0 items-center justify-center rounded-xl border border-line-muted text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
        title={t('common.action.edit')}
      >
        <SquarePenIcon className="size-4" />
      </Link>
    </div>
  )
}

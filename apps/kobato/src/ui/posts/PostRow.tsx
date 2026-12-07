import type { AdminPostDto } from '@kobato/api/contracts/admin/posts'

import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { PinIcon } from 'lucide-react'

import { formatContentEntityDate } from '@/ui/design/components/list/content-entity-date'
import { ContentEntityRow } from '@/ui/design/components/list/ContentEntityRow'
import { ContentEntityRowStatusPill } from '@/ui/design/components/list/ContentEntityRowStatusPill'

interface PostRowProps {
  post: AdminPostDto
  onFilterCategory?: (categoryId: string, categoryName: string) => void
}

export function PostRow({ post, onFilterCategory }: PostRowProps) {
  const { locale, t, tRich } = useI18n()
  const { timeZone } = useSiteIdentity()

  const dateText = formatContentEntityDate({
    published: post.published,
    dateIso: post.published ? (post.firstPublishedAt ?? post.publishedAt) : post.updatedAt,
    locale,
    timeZone,
    t,
  })

  return (
    <ContentEntityRow
      row={post}
      editTo={`/editor/post/${post.id}`}
      titleAdornment={
        post.pinnedAt !== null ? <PinIcon className="size-3.5 shrink-0 text-status-warn-fg" /> : undefined
      }
      publishedStatus={
        post.visible ? undefined : (
          <ContentEntityRowStatusPill tone="warn">{t('admin.content.status.unlisted')}</ContentEntityRowStatusPill>
        )
      }
      subtitle={
        <>
          {tRich('admin.posts.row.authorIn', {
            author: post.authorName || '—',
            categoryName: post.category || t('admin.posts.row.noCategory'),
            // oxlint-disable-next-line react/no-unstable-nested-components
            category: (chunks) =>
              post.categoryId !== null && onFilterCategory ? (
                <button
                  type="button"
                  onClick={() => onFilterCategory(post.categoryId!, post.category || post.categoryId!)}
                  className="hover:text-foreground hover:underline"
                >
                  {chunks}
                </button>
              ) : (
                <>{chunks}</>
              ),
          })}
          {' · '}
          {dateText}
        </>
      }
    />
  )
}

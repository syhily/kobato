import type { AdminCommentWire as AdminComment } from '@kobato/api/contracts/admin/comments'
import type { ReactNode } from 'react'

import { avatarImageUrl } from '@kobato/api/floor/assets/avatar'
import { formatLocalDate } from '@kobato/api/floor/settings/site-date'
import { idStr } from '@kobato/api/floor/utils/id'
import { safeHref } from '@kobato/api/floor/utils/safe-url'
import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { commentBodyPlainText } from '@kobato/sdk/document/comment-body-helpers'
import { CommentContentHtml } from '@kobato/sdk/document/CommentContentHtml'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Avatar, AvatarFallback, AvatarImage } from '@kobato/sdk/document/ui/avatar'
import { Button } from '@kobato/sdk/document/ui/button'
import { Image } from '@kobato/sdk/document/ui/image'
import { CheckIcon, ImageIcon, LinkIcon, ReplyIcon, SquarePenIcon, Trash2Icon, UserIcon, XIcon } from 'lucide-react'

import type { CommentActions } from '@/ui/comments/use-comments-controller'

import { Badge } from '@/ui/design/components/badge'

const ADMIN_DATE_FORMAT = 'yyyy-LL-dd HH:mm'

export function renderReplyAuthor(chunks: ReactNode[]): ReactNode {
  return <span className="underline-offset-2 hover:underline">{chunks}</span>
}
const REPLY_SNIPPET_MAX = 60

export interface AdminCommentRowProps {
  comment: AdminComment
  parentLookup: Map<string, AdminComment>
  actions: CommentActions
}

export function AdminCommentRow({ comment, parentLookup, actions }: AdminCommentRowProps) {
  const { t, tRich } = useI18n()
  const config = useSiteIdentity()
  const authorHref = safeHref(comment.link)

  const initial = (comment.name || comment.email || '?').slice(0, 1).toUpperCase()

  const parent = resolveParent(comment, parentLookup)

  const badgeStyle: { [key: `--${string}`]: string } = {
    '--badge-bg': comment.badgeColor || 'var(--brand)',
    '--badge-fg': comment.badgeTextColor || 'var(--primary-foreground)',
  }

  return (
    <div
      data-slot="admin-comment-row"
      className="group flex flex-col gap-4 px-4 py-3 transition-colors hover:bg-muted/50 md:flex-row"
    >
      <div className="flex min-w-0 items-start gap-3 md:flex-1">
        <Avatar size="lg">
          <AvatarImage src={avatarImageUrl(comment.userId)} alt={comment.name} />
          <AvatarFallback variant="muted" size="sm" weight="semibold">
            {initial}
          </AvatarFallback>
        </Avatar>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => actions.filterByAuthor(idStr(comment.userId), comment.name)}
              title={t('admin.comments.row.filterByAuthor', { name: comment.name })}
              className="cursor-pointer truncate text-left font-semibold hover:text-primary focus-visible:text-primary focus-visible:outline-none"
            >
              {comment.name}
            </button>
            {authorHref && (
              <a
                href={authorHref}
                target="_blank"
                rel="nofollow noreferrer"
                aria-label={t('admin.comments.row.visitSite', { name: comment.name })}
                className="text-muted-foreground hover:text-foreground [&_svg]:size-3.5"
              >
                <LinkIcon />
              </a>
            )}
            {comment.badgeName && (
              <Badge variant="custom" style={badgeStyle}>
                {comment.badgeName}
              </Badge>
            )}
            {comment.deleteRequestedAt ? (
              <Badge variant="destructive-outline">{t('admin.comments.row.deleteRequested')}</Badge>
            ) : comment.isPending ? (
              <Badge variant="secondary">{t('admin.comments.row.pending')}</Badge>
            ) : (
              <Badge variant="secondary">{t('admin.comments.row.approved')}</Badge>
            )}
          </div>

          <p className="mt-0.5 truncate text-admin-sm text-muted-foreground">
            {comment.createAt ? formatLocalDate(comment.createAt, ADMIN_DATE_FORMAT, config) : ''}
            {comment.pageTitle && (
              <>
                {' · '}
                <button
                  type="button"
                  onClick={() => actions.filterByPage(comment.pagePublicId ?? '', comment.pageTitle ?? '')}
                  title={t('admin.comments.row.filterByPage', { title: comment.pageTitle })}
                  className="hover:text-foreground"
                >
                  {comment.pageTitle}
                </button>
              </>
            )}
          </p>

          {parent && (
            <p className="mt-1 truncate text-sm text-muted-foreground">
              <ReplyIcon className="mr-1 inline size-3 align-icon-nudge" />
              {tRich('admin.comments.row.repliedTo', {
                name: parent.name,
                author: renderReplyAuthor,
              })}
              <span className="text-foreground/70"> “{snippet(parent.body, REPLY_SNIPPET_MAX)}”</span>
            </p>
          )}

          <div className="mt-2">
            <CommentContentHtml content={comment.content} />
          </div>

          <div className="mt-4 flex flex-row flex-wrap items-center gap-2">
            {comment.isPending && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={actions.isApproving(comment)}
                onClick={() => actions.approve(comment)}
                aria-label={t('admin.comments.row.approveAria')}
              >
                <CheckIcon data-icon="sm" />
                <span className="hidden sm:inline">{t('admin.comments.row.approve')}</span>
              </Button>
            )}
            <Button
              type="button"
              size="xs"
              variant="quiet"
              onClick={() => actions.reply(comment)}
              aria-label={t('admin.comments.row.reply')}
            >
              <ReplyIcon data-icon="sm" />
              <span className="hidden sm:inline">{t('admin.comments.row.reply')}</span>
            </Button>
            <Button
              type="button"
              size="xs"
              variant="quiet"
              onClick={() => actions.edit(comment)}
              aria-label={t('admin.comments.row.edit')}
            >
              <SquarePenIcon data-icon="sm" />
              <span className="hidden sm:inline">{t('admin.comments.row.edit')}</span>
            </Button>
            <Button
              type="button"
              size="xs"
              variant="quiet"
              onClick={() => actions.editUser(comment)}
              aria-label={t('admin.comments.row.editUser')}
            >
              <UserIcon data-icon="sm" />
              <span className="hidden sm:inline">{t('admin.comments.row.editUser')}</span>
            </Button>
            {comment.pagePermalink && (
              <Button
                type="button"
                size="xs"
                variant="quiet"
                render={
                  <a
                    href={comment.pagePermalink}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={t('admin.comments.row.viewPage')}
                  />
                }
              >
                <LinkIcon data-icon="sm" />
                <span className="hidden sm:inline">{t('admin.comments.row.viewPage')}</span>
              </Button>
            )}
            <Button
              type="button"
              size="xs"
              variant="quiet-danger"
              disabled={actions.isRemoving(comment)}
              onClick={() => actions.remove(comment)}
              aria-label={t('admin.comments.row.delete')}
            >
              <Trash2Icon data-icon="sm" />
              <span className="hidden sm:inline">{t('admin.comments.row.delete')}</span>
            </Button>
            {comment.deleteRequestedAt && (
              <>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={actions.isResolvingDeletion(comment)}
                  onClick={() => actions.rejectDeletion(comment)}
                  aria-label={t('admin.comments.row.rejectDeletionAria')}
                >
                  <XIcon data-icon="sm" />
                  <span className="hidden sm:inline">{t('admin.comments.row.rejectDeletion')}</span>
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="destructive"
                  disabled={actions.isResolvingDeletion(comment)}
                  onClick={() => actions.approveDeletion(comment)}
                  aria-label={t('admin.comments.row.approveDeletionAria')}
                >
                  <CheckIcon data-icon="sm" />
                  <span className="hidden sm:inline">{t('admin.comments.row.approveDeletion')}</span>
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {comment.pageCover ? (
        <div className="hidden aspect-16/10 w-admin-thumb shrink-0 self-start overflow-hidden rounded-xl bg-muted md:block">
          <Image src={comment.pageCover} alt="" width={200} height={125} fill fit="cover" loading="lazy" />
        </div>
      ) : comment.pageTitle ? (
        <div className="hidden aspect-16/10 w-admin-thumb shrink-0 items-center justify-center self-start rounded-xl bg-muted text-muted-foreground md:flex">
          <ImageIcon className="size-5" />
        </div>
      ) : null}
    </div>
  )
}

function resolveParent(comment: AdminComment, parentLookup: Map<string, AdminComment>): AdminComment | null {
  if (comment.rootId) {
    const direct = parentLookup.get(comment.rootId)
    if (direct) {
      return direct
    }
  }
  if (comment.rid > 0) {
    for (const candidate of parentLookup.values()) {
      if (candidate.rid === comment.rid && candidate.id !== comment.id) {
        return candidate
      }
    }
  }
  return null
}

function snippet(body: AdminComment['body'], max: number): string {
  const text = commentBodyPlainText(body).replace(/\s+/g, ' ').trim()
  if (text.length <= max) {
    return text
  }
  return `${text.slice(0, max)}…`
}

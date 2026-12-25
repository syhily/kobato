import type { AdminCommentWire } from '@kobato/api/contracts/admin/comments'
import type { AdminUserDto } from '@kobato/api/contracts/admin/users'
import type { NavigateFunction } from 'react-router'

import { avatarImageUrl } from '@kobato/api/floor/assets/avatar'
import { ROLE_LABEL_KEYS } from '@kobato/api/floor/auth/roles'
import { formatLocalDate } from '@kobato/api/floor/settings/site-date'
import { orpcQuery } from '@kobato/sdk/browser/orpc-query'
import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { cn } from '@kobato/sdk/document/cn'
import { CommentContentHtml } from '@kobato/sdk/document/CommentContentHtml'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Avatar, AvatarFallback, AvatarImage } from '@kobato/sdk/document/ui/avatar'
import { Badge } from '@kobato/sdk/document/ui/badge'
import { Button } from '@kobato/sdk/document/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kobato/sdk/document/ui/card'
import { Separator } from '@kobato/sdk/document/ui/separator'
import { Skeleton } from '@kobato/sdk/document/ui/skeleton'
import { type InfiniteData, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftIcon } from 'lucide-react'
import { Link } from 'react-router'

import { AdminListPage } from '@/ui/design/components/list/AdminListPage'
import { UserEditForm } from '@/ui/users/UserEditForm'
import { UserOperationsCard } from '@/ui/users/UserOperationsCard'

const DATE_FORMAT = 'yyyy-LL-dd HH:mm'

type UsersListPage = { users: AdminUserDto[]; total: number; hasMore: boolean }

interface UserDetailViewProps {
  userId: string
  currentUserId: string
  navigate: NavigateFunction
  passkeyEnabled: boolean
}

export function UserDetailView({ userId, currentUserId, navigate, passkeyEnabled }: UserDetailViewProps) {
  const { t } = useI18n()
  const config = useSiteIdentity()
  const queryClient = useQueryClient()

  const userQuery = useQuery({
    ...orpcQuery.admin.users.get.queryOptions({ input: { id: userId } }),
    placeholderData: () => {
      for (const [, data] of queryClient.getQueriesData<InfiniteData<UsersListPage, number>>({
        queryKey: orpcQuery.admin.users.list.key(),
      })) {
        const row = data?.pages.flatMap((page) => page.users).find((candidate) => candidate.id === userId)
        if (row) {
          return { user: row }
        }
      }
      return undefined
    },
  })

  const commentsQuery = useQuery(
    orpcQuery.admin.comments.loadAll.queryOptions({
      input: { offset: 0, limit: 10, userId },
    }),
  )

  const user = userQuery.data?.user ?? null
  const comments: AdminCommentWire[] = commentsQuery.data?.comments ?? []

  if (userQuery.isError) {
    return (
      <AdminListPage>
        <div className="flex flex-col items-center justify-center gap-2 py-32 text-muted-foreground">
          <p className="text-lg text-foreground">{t('admin.list.loadFailed')}</p>
          <p className="text-sm">{userQuery.error?.message ?? t('admin.list.retryHint')}</p>
          <div className="mt-4">
            <Button type="button" variant="outline" onClick={() => void userQuery.refetch()}>
              {t('common.action.retry')}
            </Button>
          </div>
        </div>
      </AdminListPage>
    )
  }

  if (!user) {
    return <UserDetailSkeleton />
  }

  const initial = (user.name || user.email || '?').slice(0, 1).toUpperCase()
  const badgeStyle: { [key: `--${string}`]: string } = {
    '--badge-bg': user.badgeColor || 'var(--primary)',
    '--badge-fg': user.badgeTextColor || 'var(--primary-foreground)',
  }

  return (
    <AdminListPage>
      <header className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => void navigate('/admin/security/users')}
            aria-label={t('admin.users.detail.back')}
          >
            <ArrowLeftIcon />
          </Button>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{t('admin.users.detail.title')}</h1>
            <p className="text-sm text-muted-foreground">{t('admin.users.detail.description')}</p>
          </div>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-1">
          <Card>
            <CardContent className="flex flex-col items-center gap-4 text-center">
              <Avatar className="size-20">
                <AvatarImage src={avatarImageUrl(user.id)} alt={user.name} />
                <AvatarFallback className="text-lg font-semibold">{initial}</AvatarFallback>
              </Avatar>
              <div>
                <div className="text-lg font-semibold">{user.name}</div>
                <div className="text-sm text-muted-foreground">{user.email}</div>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {user.role === 'admin' && <Badge variant="secondary">{t(ROLE_LABEL_KEYS.admin)}</Badge>}
                {user.role === 'author' && <Badge variant="secondary">{t(ROLE_LABEL_KEYS.author)}</Badge>}
                {user.role === 'visitor' && <Badge variant="secondary">{t(ROLE_LABEL_KEYS.visitor)}</Badge>}
                {user.role === null && <Badge variant="outline">{t('common.role.anonymous')}</Badge>}
                {user.deletedAt ? (
                  <Badge variant="quiet">{t('admin.users.status.deleted')}</Badge>
                ) : user.isMuted ? (
                  <Badge variant="destructive">{t('admin.users.status.muted')}</Badge>
                ) : (
                  <Badge variant="secondary">{t('admin.users.status.normal')}</Badge>
                )}
                {user.badgeName && (
                  <Badge variant="custom" style={badgeStyle}>
                    {user.badgeName}
                  </Badge>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('admin.users.detail.stats')}</CardTitle>
              <CardDescription>{t('admin.users.detail.statsDescription')}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('admin.users.detail.commentCount')}</span>
                <span className="font-medium">{user.commentCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('admin.users.detail.pending')}</span>
                <span className={cn('font-medium', user.pendingCount > 0 && 'text-destructive')}>
                  {user.pendingCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('admin.users.detail.lastComment')}</span>
                <span>
                  {user.lastCommentAt ? formatLocalDate(new Date(user.lastCommentAt), DATE_FORMAT, config) : '—'}
                </span>
              </div>
              <div className="my-2">
                <Separator />
              </div>

              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('admin.users.detail.registered')}</span>
                <span>{formatLocalDate(new Date(user.createdAt), DATE_FORMAT, config)}</span>
              </div>
              {passkeyEnabled && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Passkey</span>
                  <span className="font-medium">{user.passkeyCount}</span>
                </div>
              )}
            </CardContent>
          </Card>

          <UserOperationsCard
            user={user}
            currentUserId={currentUserId}
            passkeyEnabled={passkeyEnabled}
            onDeleted={() => void navigate('/admin/security/users')}
          />
        </div>

        <div className="flex flex-col gap-6 lg:col-span-2">
          <UserEditForm user={user} />

          <Card>
            <CardHeader>
              <CardTitle>
                <span className="flex items-center justify-between gap-2">
                  <span>{t('admin.users.detail.recentComments')}</span>
                  {comments.length > 0 && (
                    <span className="text-xs font-normal text-muted-foreground">
                      {t('admin.users.detail.showing', { count: comments.length })}
                    </span>
                  )}
                </span>
              </CardTitle>
              <CardDescription>{t('admin.users.detail.recentCommentsDescription')}</CardDescription>
            </CardHeader>
            <CardContent>
              {commentsQuery.isPending && comments.length === 0 ? (
                <div className="h-32 w-full">
                  <Skeleton className="size-full" />
                </div>
              ) : commentsQuery.isError ? (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm text-destructive">{t('admin.users.detail.commentsLoadFailed')}</p>
                  <Button type="button" variant="outline" size="sm" onClick={() => void commentsQuery.refetch()}>
                    {t('common.action.retry')}
                  </Button>
                </div>
              ) : comments.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('admin.users.detail.noComments')}</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {comments.map((c) => (
                    <li key={c.id} className="border-b pb-3 last:border-b-0 last:pb-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {c.pageTitle && c.pagePublicId && (
                          <Link
                            to={`/admin/comments?pageKey=${encodeURIComponent(c.pagePublicId)}`}
                            className="font-medium hover:underline"
                          >
                            {c.pageTitle}
                          </Link>
                        )}
                        <span className="text-muted-foreground">
                          {c.createAt && formatLocalDate(c.createAt, DATE_FORMAT, config)}
                        </span>
                        {c.isPending && <Badge variant="destructive">{t('admin.users.detail.pending')}</Badge>}
                      </div>
                      <div className="mt-1">
                        <CommentContentHtml content={c.content} variant="excerpt" />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminListPage>
  )
}

function UserDetailSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card>
        <CardContent className="flex flex-col items-center gap-3 text-center">
          <div className="size-20">
            <Skeleton className="size-full rounded-full" />
          </div>
          <div className="h-4 w-24">
            <Skeleton className="size-full" />
          </div>
          <div className="h-3 w-32">
            <Skeleton className="size-full" />
          </div>
        </CardContent>
      </Card>
      <div className="lg:col-span-2">
        <Card>
          <CardContent>
            <div className="h-64 w-full">
              <Skeleton className="size-full" />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

import type { AdminUserDto } from '@kobato/api/contracts/admin/users'
import type { SiteIdentitySettings } from '@kobato/api/floor/settings/types'
import type { FragmentInstance, Ref } from 'react'

import { avatarImageUrl } from '@kobato/api/floor/assets/avatar'
import { ROLE_LABEL_KEYS } from '@kobato/api/floor/auth/roles'
import { formatLocalDate, formatShowDate } from '@kobato/api/floor/settings/site-date'
import { SearchIcon } from 'lucide-react'
import { Fragment, memo } from 'react'
import { Link, useNavigate } from 'react-router'

import { Avatar, AvatarFallback, AvatarImage } from '@/ui/design/components/avatar'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/ui/design/components/empty'
import { Skeleton } from '@/ui/design/components/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/ui/design/components/table'
import { cn } from '@/ui/design/lib/cn'
import { useI18n } from '@/ui/design/lib/I18nProvider'
import { skeletonKeys } from '@/ui/design/lib/skeleton-keys'
import { useDocumentClock } from '@/ui/design/lib/use-document-clock'

const DATE_FORMAT = 'yyyy-LL-dd'

interface UsersTableProps {
  rows: AdminUserDto[]
  config: SiteIdentitySettings
  isLoading: boolean
  sentinelRef?: Ref<FragmentInstance>
}

export function UsersTable({ rows, config, isLoading, sentinelRef }: UsersTableProps) {
  const { t } = useI18n()
  const now = useDocumentClock()
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead variant="column">{t('admin.users.table.user')}</TableHead>
          <TableHead variant="column">{t('admin.users.table.role')}</TableHead>
          <TableHead variant="column">{t('admin.users.table.status')}</TableHead>
          <TableHead variant="column">{t('admin.users.table.registered')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {isLoading ? (
          <UsersSkeleton />
        ) : rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={4} padding="none">
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <SearchIcon />
                  </EmptyMedia>
                  <EmptyTitle>{t('admin.users.empty')}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            </TableCell>
          </TableRow>
        ) : (
          rows.map((user, index) =>
            index === rows.length - 1 ? (
              <Fragment key={user.id} ref={sentinelRef}>
                <UserRow user={user} config={config} now={now} />
              </Fragment>
            ) : (
              <UserRow key={user.id} user={user} config={config} now={now} />
            ),
          )
        )}
      </TableBody>
    </Table>
  )
}

interface UserRowProps {
  user: AdminUserDto
  config: SiteIdentitySettings
  now: Date
}

const UserRow = memo(function UserRow({ user, config, now }: UserRowProps) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const initial = (user.name || user.email || '?').slice(0, 1).toUpperCase()
  const detailPath = `/admin/security/users/${user.id}`

  const statusText = user.deletedAt
    ? t('admin.users.status.deleted')
    : user.isMuted
      ? t('admin.users.status.muted')
      : t('admin.users.status.normal')
  const statusClass = user.deletedAt ? 'text-muted-foreground' : user.isMuted ? 'text-destructive' : 'text-foreground'

  const createdDate = new Date(user.createdAt)

  return (
    <TableRow
      interactive
      onClick={(e) => {
        if (e.target instanceof Element && e.target.closest('a, button, [role="menuitem"]')) {
          return
        }
        void navigate(detailPath)
      }}
    >
      <TableCell padding="md">
        <div className="flex items-center gap-3">
          <Avatar size="lg">
            <AvatarImage src={avatarImageUrl(user.id)} alt={user.name} />
            <AvatarFallback size="xs" weight="semibold">
              {initial}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <Link
              to={detailPath}
              prefetch="intent"
              onClick={(e) => e.stopPropagation()}
              className="block truncate font-medium hover:underline"
            >
              {user.name || t('common.role.anonymous')}
            </Link>
            <div className="truncate text-sm text-muted-foreground">{user.email}</div>
          </div>
        </div>
      </TableCell>
      <TableCell padding="md">
        <span className="text-sm">
          {user.role === null ? t('common.role.anonymous') : t(ROLE_LABEL_KEYS[user.role])}
        </span>
      </TableCell>
      <TableCell padding="md">
        <span className={cn('text-sm', statusClass)}>{statusText}</span>
      </TableCell>
      <TableCell padding="md">
        <div>
          <div className="text-sm">{formatLocalDate(createdDate, DATE_FORMAT, config)}</div>
          <div className="text-xs text-muted-foreground">{formatShowDate(createdDate, config, now)}</div>
        </div>
      </TableCell>
    </TableRow>
  )
})

function UsersSkeleton() {
  return (
    <>
      {skeletonKeys(5).map((key) => (
        <TableRow key={key}>
          <TableCell colSpan={4} padding="roomy">
            <div className="flex items-center gap-3">
              <div className="size-10 shrink-0">
                <Skeleton radius="full" fill />
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="h-4 w-32">
                  <Skeleton fill />
                </div>
                <div className="h-3 w-48">
                  <Skeleton fill />
                </div>
              </div>
            </div>
          </TableCell>
        </TableRow>
      ))}
    </>
  )
}

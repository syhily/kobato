import type { AdminUserDto } from '@kobato/api/contracts/admin/users'
import type { SiteIdentitySettings } from '@kobato/api/floor/settings/types'

import { avatarImageUrl } from '@kobato/api/floor/assets/avatar'
import { ROLE_LABEL_KEYS } from '@kobato/api/floor/auth/roles'
import { formatLocalDate, formatShowDate } from '@kobato/api/floor/settings/site-date'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Avatar, AvatarFallback, AvatarImage } from '@kobato/sdk/document/ui/avatar'
import { Skeleton } from '@kobato/sdk/document/ui/skeleton'
import { Table, TableCell, TableHead, TableHeader, TableRow } from '@kobato/sdk/document/ui/table'
import { useDocumentClock } from '@kobato/sdk/document/use-document-clock'
import { SearchIcon } from 'lucide-react'
import { memo } from 'react'
import { Link, useNavigate } from 'react-router'

import {
  AdminInfiniteListBody,
  type AdminInfiniteListBodyList,
} from '@/ui/design/components/list/AdminInfiniteListBody'
import { skeletonKeys } from '@/ui/design/lib/skeleton-keys'

const DATE_FORMAT = 'yyyy-LL-dd'

interface UsersTableProps {
  list: AdminInfiniteListBodyList<AdminUserDto>
  config: SiteIdentitySettings
}

export function UsersTable({ list, config }: UsersTableProps) {
  const { t } = useI18n()
  const now = useDocumentClock()
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="px-4 py-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {t('admin.users.table.user')}
          </TableHead>
          <TableHead className="px-4 py-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {t('admin.users.table.role')}
          </TableHead>
          <TableHead className="px-4 py-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {t('admin.users.table.status')}
          </TableHead>
          <TableHead className="px-4 py-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {t('admin.users.table.registered')}
          </TableHead>
        </TableRow>
      </TableHeader>
      <AdminInfiniteListBody
        list={list}
        noun="admin.list.noun.users"
        skeleton={<UsersSkeleton />}
        empty={{ icon: <SearchIcon />, title: t('admin.users.empty') }}
        rowKey={(user) => user.id}
        container="table"
        columns={4}
      >
        {(user) => <UserRow user={user} config={config} now={now} />}
      </AdminInfiniteListBody>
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
      onClick={(e) => {
        if (e.target instanceof Element && e.target.closest('a, button, [role="menuitem"]')) {
          return
        }
        void navigate(detailPath)
      }}
      className="cursor-pointer"
    >
      <TableCell className="p-4">
        <div className="flex items-center gap-3">
          <Avatar className="size-10">
            <AvatarImage src={avatarImageUrl(user.id)} alt={user.name} />
            <AvatarFallback className="text-xs font-semibold">{initial}</AvatarFallback>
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
      <TableCell className="p-4">
        <span className="text-sm">
          {user.role === null ? t('common.role.anonymous') : t(ROLE_LABEL_KEYS[user.role])}
        </span>
      </TableCell>
      <TableCell className="p-4">
        <span className={cn('text-sm', statusClass)}>{statusText}</span>
      </TableCell>
      <TableCell className="p-4">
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
          <TableCell colSpan={4} className="py-4">
            <div className="flex items-center gap-3">
              <div className="size-10 shrink-0">
                <Skeleton className="size-full rounded-full" />
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="h-4 w-32">
                  <Skeleton className="size-full" />
                </div>
                <div className="h-3 w-48">
                  <Skeleton className="size-full" />
                </div>
              </div>
            </div>
          </TableCell>
        </TableRow>
      ))}
    </>
  )
}

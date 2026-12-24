import type { AdminSessionItem } from '@kobato/api/contracts/admin/users'

import { avatarImageUrl } from '@kobato/api/floor/assets/avatar'
import { ROLE_LABEL_KEYS, ROLE_LEVELS, type Role } from '@kobato/api/floor/auth/roles'
import { formatLocalDate } from '@kobato/api/floor/settings/site-date'
import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Avatar, AvatarFallback, AvatarImage } from '@kobato/sdk/document/ui/avatar'
import { Badge } from '@kobato/sdk/document/ui/badge'
import { Button } from '@kobato/sdk/document/ui/button'
import { LogOutIcon, MonitorIcon } from 'lucide-react'
import { Link } from 'react-router'

import { maskIp } from '@/ui/design/lib/mask'

const DATE_FORMAT = 'yyyy-LL-dd HH:mm'

interface AdminSessionRowProps {
  item: AdminSessionItem
  submitting: boolean
  onRevoke: (item: AdminSessionItem) => void
  config: ReturnType<typeof useSiteIdentity>
}

function isKnownRole(value: string): value is Role {
  return value in ROLE_LEVELS
}

const ROLE_BADGE_VARIANTS: Record<Role, 'error' | 'info' | 'success'> = {
  admin: 'error',
  author: 'info',
  visitor: 'success',
}

export function AdminSessionRow({ item, submitting, onRevoke, config }: AdminSessionRowProps) {
  const { t } = useI18n()
  const label = item.label
  const initial = (item.userName || item.userEmail || '?').slice(0, 1).toUpperCase()

  return (
    <div
      data-slot="admin-session-row"
      className={cn('group relative flex flex-wrap items-start gap-3 px-4 py-3 transition-colors', 'hover:bg-muted/50')}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Avatar size="lg">
          <AvatarImage src={avatarImageUrl(item.userId)} alt={item.userName} />
          <AvatarFallback>{initial}</AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/admin/security/users/${item.userId}`} className="text-sm font-medium hover:underline">
              {item.userName}
            </Link>
            <span className="text-xs text-muted-foreground">{item.userEmail}</span>
            {!!item.userRole && isKnownRole(item.userRole) && (
              <Badge variant={ROLE_BADGE_VARIANTS[item.userRole]} soft>
                {t(ROLE_LABEL_KEYS[item.userRole])}
              </Badge>
            )}
            {item.isCurrent && (
              <Badge variant="success" soft>
                {t('admin.sessions.current')}
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <MonitorIcon className="size-3.5 text-muted-foreground" />
            <span>{label}</span>
            <span className="text-muted-foreground">·</span>
            <span className="break-all">{maskIp(item.ip) || '—'}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            {t('admin.sessions.login')} {formatLocalDate(new Date(item.loginAtIso), DATE_FORMAT, config)}
            <span className="mx-1.5 text-muted-foreground/60">·</span>
            {t('admin.sessions.active')} {formatLocalDate(new Date(item.lastActiveAtIso), DATE_FORMAT, config)}
            <span className="mx-1.5 text-muted-foreground/60">·</span>
            {t('admin.sessions.expires')} {formatLocalDate(new Date(item.expiresAtIso), DATE_FORMAT, config)}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center self-center">
        <Button type="button" variant="outline" size="sm" disabled={submitting} onClick={() => onRevoke(item)}>
          <LogOutIcon data-icon="inline-start" /> {t('admin.sessions.revoke')}
        </Button>
      </div>
    </div>
  )
}

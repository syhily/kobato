import { avatarImageUrl } from '@kobato/api/floor/assets/avatar'
import { ROLE_LABEL_KEYS } from '@kobato/api/floor/auth/roles'
import { Avatar, AvatarFallback, AvatarImage } from '@kobato/ui/components/avatar'
import { Button } from '@kobato/ui/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@kobato/ui/components/dropdown-menu'
import { warmNotificationsDrawerChunk } from '@kobato/ui/components/notifications/LazyNotificationsDrawer'
import { NotificationBadge } from '@kobato/ui/components/notifications/NotificationBadge'
import { useI18n } from '@kobato/ui/lib/I18nProvider'
import { useLogout } from '@kobato/ui/lib/use-logout'
import { BellIcon, LogOutIcon, MessageSquareIcon, MonitorIcon, SettingsIcon, UserIcon } from 'lucide-react'
import { Link } from 'react-router'

import type { HeaderCurrentUser } from '@/ui/chrome/Header'

interface Props {
  currentUser: HeaderCurrentUser
  logoutRedirectTo: string
  unreadCount: number | null
  onOpenNotifications: () => void
  defaultOpen?: boolean
}

export function UserMenu({
  currentUser,
  logoutRedirectTo,
  unreadCount,
  onOpenNotifications,
  defaultOpen = false,
}: Props) {
  const logout = useLogout()
  const { t } = useI18n()
  const initial = (currentUser.name || '?').slice(0, 1).toUpperCase()
  const canEnterAdmin = currentUser.role === 'admin' || currentUser.role === 'author'
  const badgeCount = unreadCount ?? 0
  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="relative size-9 rounded-full"
            aria-label={
              badgeCount > 0 ? t('public.chrome.userMenuUnread', { count: badgeCount }) : t('public.chrome.userMenu')
            }
          >
            {' '}
            <Avatar className="size-8">
              <AvatarImage src={avatarImageUrl(currentUser.id)} alt={currentUser.name} />
              <AvatarFallback>{initial}</AvatarFallback>
            </Avatar>
            {badgeCount > 0 ? (
              <span
                className="absolute top-0 right-0 size-2.5 rounded-full bg-destructive ring-2 ring-background"
                aria-hidden
              />
            ) : null}
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">{currentUser.name}</span>
          <span className="text-xs font-normal text-muted-foreground">{t(ROLE_LABEL_KEYS[currentUser.role])}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => onOpenNotifications()} onPointerEnter={warmNotificationsDrawerChunk}>
          <BellIcon /> {t('public.chrome.notifications')}
          <NotificationBadge count={badgeCount} className="px-1.5 text-[11px] leading-none" />
        </DropdownMenuItem>
        <DropdownMenuItem
          render={
            <Link to="/admin/me/comments" prefetch="intent">
              <MessageSquareIcon /> {t('public.chrome.myComments')}
            </Link>
          }
        />
        <DropdownMenuItem
          render={
            <Link to="/admin/me/sessions" prefetch="intent">
              <MonitorIcon /> {t('public.chrome.mySessions')}
            </Link>
          }
        />
        <DropdownMenuItem
          render={
            <Link to="/admin/me/profile" prefetch="intent">
              <UserIcon /> {t('public.chrome.profile')}
            </Link>
          }
        />
        {canEnterAdmin && (
          <DropdownMenuItem
            render={
              <Link to="/admin/" prefetch="intent">
                <SettingsIcon /> {t('public.chrome.admin')}
              </Link>
            }
          />
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void logout(logoutRedirectTo)}>
          <LogOutIcon /> {t('public.chrome.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

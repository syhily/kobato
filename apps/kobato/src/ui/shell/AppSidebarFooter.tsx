import { avatarImageUrl } from '@kobato/api/floor/assets/avatar'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Avatar, AvatarFallback, AvatarImage } from '@kobato/sdk/document/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@kobato/sdk/document/ui/dropdown-menu'
import { useLogout } from '@kobato/sdk/document/use-logout'
import { ChevronsUpDownIcon, InfoIcon, LogOutIcon, MessageSquareIcon, MonitorIcon, UserIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { SidebarFooter, SidebarMenu, SidebarMenuItem } from '@/ui/design/components/sidebar'
import { VersionDialog } from '@/ui/shell/VersionDialog'

interface AppSidebarFooterProps {
  id: string
  name: string
  email: string
  unreadCount: number | null
}

export function AppSidebarFooter({ id, name, email, unreadCount }: AppSidebarFooterProps) {
  const { t } = useI18n()
  const [versionOpen, setVersionOpen] = useState(false)
  const logout = useLogout()
  const initial = (name || email || '?').slice(0, 1).toUpperCase()
  const badgeCount = unreadCount ?? 0

  return (
    <SidebarFooter className="gap-0 p-5">
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  aria-label={
                    badgeCount > 0
                      ? t('public.chrome.userMenuUnread', { count: badgeCount })
                      : t('public.chrome.userMenu')
                  }
                >
                  <span className="relative">
                    <Avatar>
                      {id ? <AvatarImage src={avatarImageUrl(id)} alt={name} /> : null}
                      <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">
                        {initial}
                      </AvatarFallback>
                    </Avatar>
                    {badgeCount > 0 ? (
                      <span
                        className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-destructive ring-2 ring-sidebar"
                        aria-hidden
                      />
                    ) : null}
                  </span>
                  <div className="grid flex-1 text-left leading-tight">
                    <span className="truncate font-semibold">{name || t('common.role.admin')}</span>
                    <span className="truncate text-xs text-muted-foreground">{email}</span>
                  </div>
                  <ChevronsUpDownIcon className="ml-auto size-4 text-muted-foreground" />
                </button>
              }
            />
            <DropdownMenuContent align="start" sideOffset={8} className="min-w-(--anchor-width) px-3 pt-3">
              <DropdownMenuLabel className="flex items-center gap-3 rounded-xl p-3">
                <Avatar className="size-10">
                  {id ? <AvatarImage src={avatarImageUrl(id)} alt={name} /> : null}
                  <AvatarFallback className="bg-primary text-sm font-semibold text-primary-foreground">
                    {initial}
                  </AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-base font-semibold">{name}</span>
                  <span className="truncate text-xs font-normal text-muted-foreground">{email}</span>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="my-2" />
              <DropdownMenuItem
                render={
                  <Link to="/admin/me/profile" prefetch="intent">
                    <UserIcon className="mr-2 size-4" />
                    {t('public.chrome.profile')}
                  </Link>
                }
                className="my-0.5 rounded-xl px-3 py-2"
              />
              <DropdownMenuItem
                render={
                  <Link to="/admin/me/comments" prefetch="intent">
                    <MessageSquareIcon className="mr-2 size-4" />
                    {t('public.chrome.myComments')}
                  </Link>
                }
                className="my-0.5 rounded-xl px-3 py-2"
              />
              <DropdownMenuItem
                render={
                  <Link to="/admin/me/sessions" prefetch="intent">
                    <MonitorIcon className="mr-2 size-4" />
                    {t('public.chrome.mySessions')}
                  </Link>
                }
                className="my-0.5 rounded-xl px-3 py-2"
              />
              <DropdownMenuSeparator className="my-2" />
              <DropdownMenuItem onClick={() => setVersionOpen(true)} className="my-0.5 rounded-xl px-3 py-2">
                <InfoIcon className="mr-2 size-4" />
                {t('admin.shell.version.title')}
              </DropdownMenuItem>
              <DropdownMenuSeparator className="my-2" />
              <DropdownMenuItem onClick={() => void logout('/')} className="my-0.5 rounded-xl px-3 py-2">
                <LogOutIcon className="mr-2 size-4" />
                {t('public.chrome.signOut')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <VersionDialog open={versionOpen} onOpenChange={setVersionOpen} />
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarFooter>
  )
}

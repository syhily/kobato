import type { NavigationItem } from '@kobato/api/floor/settings/types'
import type { ReactNode } from 'react'

import { LazyNotificationsDrawer } from '@kobato/sdk/browser/notifications/LazyNotificationsDrawer'
import { useUnreadNotificationCount } from '@kobato/sdk/browser/use-notifications'
import { useNavigationSettings } from '@kobato/sdk/document/blog-settings-context'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { useState } from 'react'
import { Link } from 'react-router'

import type { HeaderCurrentUser } from '@/ui/chrome/Header'

import { Footer } from '@/ui/chrome/Footer'
import { Header } from '@/ui/chrome/Header'
import { LazyUserMenu } from '@/ui/chrome/LazyUserMenu'
import { ScrollTopButton } from '@/ui/chrome/ScrollTopButton'
import { ThemeToggle } from '@/ui/chrome/ThemeToggle'

export interface BaseLayoutProps {
  navigation?: NavigationItem[]
  footer?: boolean
  currentUser: HeaderCurrentUser | null
  pathname: string
  search: string
  children?: ReactNode
}

export function BaseLayout({ navigation, footer, currentUser, pathname, search, children }: BaseLayoutProps) {
  const navigationSection = useNavigationSettings()
  const showFooter = footer !== undefined ? footer : true
  const resolvedNavigation = navigation || navigationSection.navigation.sideNav
  const logoutRedirectTo = `${pathname}${search}`
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const { t } = useI18n()
  const unreadCount = useUnreadNotificationCount(currentUser !== null)
  const openNotifications = () => setNotificationsOpen(true)

  return (
    <div className="flex flex-col lg:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:fixed focus:top-4 focus:left-4 focus:z-modal focus:m-0 focus:size-auto focus:overflow-visible focus:rounded-md focus:bg-foreground focus:px-4 focus:py-2 focus:whitespace-normal focus:text-background focus:shadow-lg focus:clip-auto"
      >
        {t('public.chrome.skipToContent')}
      </a>
      <Header
        navigation={resolvedNavigation}
        currentUser={currentUser}
        pathname={pathname}
        logoutRedirectTo={logoutRedirectTo}
        unreadCount={unreadCount}
        onOpenNotifications={openNotifications}
      />
      {currentUser && (
        <div className="fixed top-4 right-4 z-modal hidden lg:block">
          <LazyUserMenu
            currentUser={currentUser}
            logoutRedirectTo={logoutRedirectTo}
            unreadCount={unreadCount}
            onOpenNotifications={openNotifications}
          />
        </div>
      )}
      <main id="main-content" className="flex min-w-0 flex-1 flex-col">
        {children}
        {showFooter && <Footer />}
      </main>
      <ul className="fixed right-5 bottom-5 z-9999 flex transform-gpu flex-col gap-2">
        <ScrollTopButton />
        <li className="lg:hidden">
          <ThemeToggle mode="public" variant="floating" />
        </li>
      </ul>
      {currentUser ? (
        <LazyNotificationsDrawer
          open={notificationsOpen}
          onOpenChange={setNotificationsOpen}
          isAdmin={currentUser.role === 'admin'}
          unreadCount={unreadCount}
          renderActionLink={(href) => <Link to={href} />}
        />
      ) : null}
    </div>
  )
}

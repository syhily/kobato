import type { SocialNetwork } from '@kobato/api/floor/settings/socials'
import type { NavigationItem } from '@kobato/api/floor/settings/types'

import { brandingVersionSuffix } from '@kobato/api/floor/settings/presentation'
import { useMediaQuery } from '@kobato/sdk/cards/use-media-query'
import {
  useAssetsSettingsOptional,
  useSiteIdentity,
  useSocialsSettings,
} from '@kobato/sdk/document/blog-settings-context'
import { SOCIAL_NETWORK_ICONS } from '@kobato/sdk/document/brand'
import { BrandLogo } from '@kobato/sdk/document/BrandLogo'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { safeRel } from '@kobato/sdk/document/link'
import { Button } from '@kobato/sdk/document/ui/button'
import { IconButtonContent } from '@kobato/sdk/document/ui/icon-button-content'
import { MenuIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'

import { LazyUserMenu } from '@/ui/chrome/LazyUserMenu'
import { ThemeToggle } from '@/ui/chrome/ThemeToggle'
import { SearchIconButton } from '@/ui/Search'
import { QRDialog } from '@/ui/widgets/QRDialog'

export interface HeaderCurrentUser {
  id: string
  name: string
  role: 'admin' | 'author' | 'visitor'
}

export interface HeaderProps {
  navigation: NavigationItem[]
  currentUser: HeaderCurrentUser | null
  pathname: string
  logoutRedirectTo: string
  unreadCount: number | null
  onOpenNotifications: () => void
}

const asideShellClass = cn(
  'group/aside',
  'sticky top-0 block h-screen shrink-0',
  'lg:w-55 xl:w-65',
  'max-lg:fixed max-lg:size-full',
  'max-lg:pointer-events-none max-lg:invisible max-lg:opacity-0',
  'max-lg:transition-all max-lg:duration-500',
  'z-aside-drawer',
  'max-lg:data-[state=open]:opacity-100',
  'max-lg:data-[state=open]:visible',
  'max-lg:data-[state=open]:pointer-events-auto',
  'max-lg:data-[state=open]:z-50',
)

const asideInnerClass = cn(
  'flex h-full flex-col bg-aside-bg',
  'max-lg:fixed max-lg:w-60',
  'max-lg:transition-transform max-lg:duration-400 max-lg:ease-in-out',
  'max-lg:-translate-x-full',
  'max-md:w-3/4',
  'max-lg:group-data-[state=open]/aside:translate-x-0',
)

const asideOverlayClass = cn(
  'hidden',
  'max-lg:pointer-events-none max-lg:invisible max-lg:block',
  'max-lg:group-data-[state=open]/aside:fixed',
  'max-lg:group-data-[state=open]/aside:inset-0',
  'max-lg:group-data-[state=open]/aside:visible',
  'max-lg:group-data-[state=open]/aside:pointer-events-auto',
  'max-lg:group-data-[state=open]/aside:bg-scrim',
)

const navbarBrandClass = cn(
  'shrink-0',
  'flex items-center justify-between',
  'px-5 py-4',
  'lg:px-5 lg:py-3',
  'xl:px-header-brand-x xl:pt-5 xl:pb-header-brand-b',
)

const navbarBrandImgClass = 'max-h-10 lg:max-h-15'

const mobileBrandClass = cn('block border-b border-line bg-canvas py-4 lg:hidden', 'sticky top-0 z-40')

const menuTogglerClass = cn(
  'inline-flex items-center justify-center',
  'cursor-pointer border-0 bg-transparent p-0',
  'text-2xl leading-none text-ink-1',
  'focus-visible:shadow-focus focus-visible:outline-none',
)

const siteMenuClass = 'flex-1 overflow-hidden'

const siteMenuListClass = 'py-2.5 px-3'

const siteMenuItemClass = 'relative block py-3 px-3'

const siteMenuLinkClass = cn(
  'relative block cursor-pointer no-underline',
  'text-ink-on-dark opacity-60',
  'hover:text-brand hover:opacity-100',
)

const siteSubmenuClass = cn('shrink-0 p-submenu-p', 'max-md:py-5', 'lg:max-xl:px-submenu-px-lg lg:max-xl:py-5')

function isExternalNavTarget(menu: NavigationItem): boolean {
  if (menu.target === '_blank') {
    return true
  }
  return /^https?:\/\//.test(menu.link)
}

function SocialNavIcon({ network, className }: { network: SocialNetwork; className?: string }) {
  const Icon = SOCIAL_NETWORK_ICONS[network]
  return <Icon className={className} />
}

export function Header({
  navigation,
  currentUser,
  pathname,
  logoutRedirectTo,
  unreadCount,
  onOpenNotifications,
}: HeaderProps) {
  const { title } = useSiteIdentity()
  const { t } = useI18n()
  const { socials } = useSocialsSettings()
  const assets = useAssetsSettingsOptional()
  const v = brandingVersionSuffix(assets?.branding?.logoDarkSvg)

  const [menuOpen, setMenuOpen] = useState(false)
  const isDesktop = useMediaQuery('(min-width: 1024px)', true)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuLabelId = useId()

  const [lastPathname, setLastPathname] = useState(pathname)
  if (pathname !== lastPathname) {
    setLastPathname(pathname)
    setMenuOpen(false)
  }
  useEffect(() => {
    if (!menuOpen) {
      return
    }
    const trigger = triggerRef.current
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setMenuOpen(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      trigger?.focus({ preventScroll: true })
    }
  }, [menuOpen])

  return (
    <>
      <header
        data-state={menuOpen ? 'open' : 'closed'}
        className={asideShellClass}
        role={isDesktop ? undefined : 'dialog'}
        aria-modal={!isDesktop && menuOpen ? true : undefined}
        aria-labelledby={menuLabelId}
        aria-hidden={!isDesktop && !menuOpen ? true : undefined}
        inert={!isDesktop && !menuOpen ? true : undefined}
      >
        <button
          type="button"
          className={asideOverlayClass}
          aria-hidden
          tabIndex={-1}
          onClick={() => setMenuOpen(false)}
        />
        <div className={asideInnerClass}>
          <h1 id={menuLabelId} className={navbarBrandClass}>
            <Link to="/" title={title} className="block" prefetch="intent">
              <img src={`/logo-dark.svg${v}`} alt={title} width={60} height={60} className={navbarBrandImgClass} />
            </Link>
          </h1>
          <nav className={siteMenuClass}>
            <ul className={siteMenuListClass}>
              {navigation.map((menu) => (
                <li key={`menu-${menu.link}`} className={siteMenuItemClass}>
                  {isExternalNavTarget(menu) ? (
                    <a
                      href={menu.link}
                      target={menu.target}
                      rel={safeRel(menu.target, undefined)}
                      className={siteMenuLinkClass}
                      onClick={() => setMenuOpen(false)}
                    >
                      {menu.text}
                    </a>
                  ) : (
                    <Link
                      to={menu.link}
                      prefetch="intent"
                      className={siteMenuLinkClass}
                      onClick={() => setMenuOpen(false)}
                    >
                      {menu.text}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
          <div className={siteSubmenuClass}>
            {socials.map((social) => {
              if (social.type === 'qrcode') {
                return (
                  <span key={social.name} className="mr-2">
                    <QRDialog
                      url={social.link}
                      name={social.name}
                      title={social.title ?? social.name}
                      trigger={<SocialNavIcon network={social.network} className="m-icon-inset" />}
                    />
                  </span>
                )
              }
              return (
                <span key={social.name} className="mr-2">
                  <Button
                    variant="dark"
                    size="iconSm"
                    shape="circle"
                    render={
                      <a href={social.link} target="_blank" rel="noreferrer" aria-label={social.title ?? social.name} />
                    }
                    title={social.title ?? social.name}
                  >
                    <IconButtonContent>
                      <SocialNavIcon network={social.network} className="m-icon-inset" />
                    </IconButtonContent>
                  </Button>
                </span>
              )
            })}
            <ThemeToggle mode="public" />
            <SearchIconButton />
          </div>
        </div>
      </header>
      <div className={mobileBrandClass}>
        <div className="mx-auto w-full px-3 sm:max-w-sm md:max-w-md lg:max-w-lg xl:max-w-xl 2xl:max-w-2xl">
          <div className="flex items-center">
            <Link to="/" title={title} className="block" prefetch="intent">
              <BrandLogo fit="nav" alt={title} />
            </Link>
            <div className="flex-1" />
            {currentUser && (
              <div className="mr-3">
                <LazyUserMenu
                  currentUser={currentUser}
                  logoutRedirectTo={logoutRedirectTo}
                  unreadCount={unreadCount}
                  onOpenNotifications={onOpenNotifications}
                />
              </div>
            )}
            <button
              ref={triggerRef}
              type="button"
              className={menuTogglerClass}
              aria-label={t('public.chrome.openMenu')}
              aria-expanded={menuOpen}
              aria-controls={menuLabelId}
              aria-haspopup="dialog"
              onClick={() => setMenuOpen(true)}
            >
              <MenuIcon className="block" size={24} aria-hidden />
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
